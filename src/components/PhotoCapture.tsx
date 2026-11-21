import { useEffect, useRef, useState, type CSSProperties } from 'react';

type UploadState = 'ready' | 'camera' | 'preview' | 'sending' | 'done';

const pageStyle: CSSProperties = {
  minHeight: '100vh',
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 28px)',
  background: 'radial-gradient(ellipse at 50% 0%, rgba(214,181,109,.13), transparent 48%), #0b0b0e',
  color: '#f5f2eb',
  fontFamily: 'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
};
const cardStyle: CSSProperties = {
  width: 'min(100%, 470px)',
  border: '1px solid rgba(255,255,255,.12)',
  borderRadius: 22,
  background: 'linear-gradient(155deg, rgba(255,255,255,.035), transparent 42%), rgba(18,18,22,.97)',
  padding: 'clamp(22px, 5vw, 32px)',
  boxShadow: '0 24px 80px rgba(0,0,0,.42)',
};
const primaryButton: CSSProperties = {
  width: '100%',
  minHeight: 50,
  border: 0,
  borderRadius: 13,
  padding: '13px 16px',
  background: '#d6b56d',
  color: '#17130b',
  fontWeight: 750,
  cursor: 'pointer',
  marginTop: 12,
};
const secondaryButton: CSSProperties = {
  ...primaryButton,
  color: '#f5f2eb',
  border: '1px solid rgba(255,255,255,.13)',
  background: 'rgba(255,255,255,.07)',
};
const mediaStyle: CSSProperties = {
  display: 'block',
  width: '100%',
  maxHeight: '62svh',
  aspectRatio: '4 / 5',
  marginTop: 20,
  borderRadius: 15,
  border: '1px solid rgba(255,255,255,.12)',
  background: '#050507',
  objectFit: 'contain',
};

export default function PhotoCapture() {
  const [token] = useState(() => new URLSearchParams(window.location.search).get('token') || '');
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<UploadState>('ready');
  const [error, setError] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [uploadMessage, setUploadMessage] = useState('');
  const [cameraDenied, setCameraDenied] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    // Keep the signed token in memory, not in the visible browser address bar.
    window.history.replaceState({}, document.title, window.location.pathname);
    const stopOnHide = () => {
      if (!streamRef.current) return;
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      setState(current => current === 'camera' ? 'ready' : current);
      setCameraError('Camera was paused because the page became inactive. Continue when you’re ready to try again.');
    };
    window.addEventListener('pagehide', stopOnHide);
    document.addEventListener('visibilitychange', stopOnHide);
    return () => {
      window.removeEventListener('pagehide', stopOnHide);
      document.removeEventListener('visibilitychange', stopOnHide);
      stopOnHide();
    };
  }, []);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
  };

  const enableCamera = async () => {
    setError('');
    setCameraError('');
    setCameraDenied(false);
    if (!consent) {
      setError('Please review and accept the photo submission notice first.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not available in this browser. Open this page in Safari or another modern browser using HTTPS.');
      return;
    }

    try {
      // Request permission only in response to this explicit button click.
      const nextStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user' },
      });
      streamRef.current = nextStream;
      if (!videoRef.current) {
        nextStream.getTracks().forEach(track => track.stop());
        streamRef.current = null;
        throw new Error('Camera preview could not be initialized. Please try again.');
      }
      videoRef.current.srcObject = nextStream;
      await videoRef.current.play();
      setState('camera');
    } catch (cameraFailure) {
      stopCamera();
      const name = cameraFailure instanceof DOMException ? cameraFailure.name : '';
      const denied = name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError';
      setCameraDenied(denied);
      setCameraError(denied
        ? 'Camera access was blocked. You can re-enable it in your browser’s site settings, then try again.'
        : name === 'NotFoundError'
          ? 'No camera was found on this device. Check that a camera is available, then try again.'
          : cameraFailure instanceof Error
            ? cameraFailure.message
            : 'We couldn’t start the camera. Check your browser permissions and try again.');
    }
  };

  const takePhoto = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth || !video.videoHeight) {
      setError('The camera is still starting. Please wait a moment and try again.');
      return;
    }

    const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) {
      setError('We couldn’t prepare the photo. Please try again.');
      return;
    }

    // Mirror the saved image to match the front-facing preview.
    context.translate(width, 0);
    context.scale(-1, 1);
    context.drawImage(video, 0, 0, width, height);

    // Stop every camera track immediately after the still frame is captured.
    stopCamera();
    setError('');
    setUploadMessage('');
    setState('preview');
  };

  const retakePhoto = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const context = canvas.getContext('2d');
      context?.clearRect(0, 0, canvas.width, canvas.height);
      canvas.width = 0;
      canvas.height = 0;
    }
    setError('');
    setCameraError('');
    setState('ready');
  };

  const uploadPhoto = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !token || !consent) {
      setError('This photo link is invalid or your consent is missing. Return to Messenger and ask the bot for a fresh link.');
      return;
    }

    setState('sending');
    setError('');
    setUploadMessage('Preparing your confirmed photo…');
    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(value => value ? resolve(value) : reject(new Error('We couldn’t prepare the JPEG. Please retake your photo.')), 'image/jpeg', 0.82);
      });
      if (blob.size > 2 * 1024 * 1024) {
        throw new Error('This photo is larger than 2 MB. Please retake it and try again.');
      }

      // Keep the existing signed-token API contract; no user ID is trusted from the URL.
      const response = await fetch('/api/photo-submissions', {
        method: 'POST',
        headers: {
          'Content-Type': 'image/jpeg',
          'X-ECLIPSE-PHOTO-TOKEN': token,
        },
        body: blob,
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(String(payload.error || 'Photo upload failed. Please request a new link from the bot.'));
      }
      setUploadMessage('Your photo was submitted successfully.');
      setState('done');
    } catch (uploadFailure) {
      setError(uploadFailure instanceof Error ? uploadFailure.message : 'Photo upload failed. Please try again.');
      setUploadMessage('');
      setState('preview');
    }
  };

  const eyebrow: CSSProperties = { color: '#d6b56d', fontSize: 10, letterSpacing: '.2em', fontWeight: 750, margin: 0 };
  const heading: CSSProperties = { fontSize: 'clamp(24px, 6vw, 29px)', lineHeight: 1.15, letterSpacing: '-.035em', fontWeight: 760, margin: '10px 0 8px' };
  const body: CSSProperties = { color: '#aaa6a0', fontSize: 13, lineHeight: 1.65, margin: 0 };
  const note: CSSProperties = { display: 'flex', alignItems: 'flex-start', gap: 11, marginTop: 22, padding: 15, borderRadius: 14, border: '1px solid rgba(168,223,189,.18)', background: 'rgba(168,223,189,.055)', color: '#d5d0c8', fontSize: 12, lineHeight: 1.55 };
  const alert: CSSProperties = { color: '#ffb4ab', fontSize: 12, lineHeight: 1.55, margin: '14px 0 0' };

  return (
    <main style={pageStyle}>
      <section style={cardStyle} aria-labelledby="photo-title">
        <video ref={videoRef} autoPlay playsInline muted aria-label="Live front-facing camera preview" style={{ ...mediaStyle, display: state === 'camera' ? 'block' : 'none', transform: 'scaleX(-1)' }} />
        <canvas ref={canvasRef} aria-label="Captured photo preview" style={{ ...mediaStyle, display: state === 'preview' || state === 'sending' ? 'block' : 'none' }} />
        <p style={eyebrow}>ECLIPSE · PHOTO SUBMISSION</p>
        <h1 id="photo-title" style={heading}>
          {state === 'ready' ? 'Take a photo to verify your profile' :
            state === 'camera' ? 'Frame your photo' :
              state === 'preview' || state === 'sending' ? 'Review your photo' : 'Photo received'}
        </h1>

        {state === 'ready' && (
          <>
            <p style={body}>We’ll briefly use your front-facing camera so you can take a photo for profile verification.</p>
            <div style={note}>
              <span aria-hidden="true" style={{ color: '#a8dfbd', fontSize: 17, lineHeight: 1 }}>✓</span>
              <div>
                <strong style={{ display: 'block', color: '#f5f2eb', marginBottom: 4 }}>You stay in control</strong>
                Your photo is not saved or uploaded when the camera opens or when you take the picture. You can review it first. Nothing is sent until you choose <strong>Confirm &amp; Upload</strong>.
              </div>
            </div>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginTop: 17, color: '#c9c3b9', fontSize: 12, lineHeight: 1.5 }}>
              <input
                type="checkbox"
                checked={consent}
                onChange={event => setConsent(event.target.checked)}
                style={{ marginTop: 2, accentColor: '#d6b56d' }}
              />
              <span>I understand authorized ECLIPSE dashboard administrators can view the photo if I submit it, and I agree to continue.</span>
            </label>
            {!token && <p role="alert" style={alert}>This link is missing or invalid. Return to Messenger and ask the bot for a new /photo link.</p>}
            {cameraError && (
              <div role="alert" style={{ ...alert, padding: 13, borderRadius: 12, background: 'rgba(255,180,171,.06)', border: '1px solid rgba(255,180,171,.16)' }}>
                {cameraError}
                {cameraDenied && <p style={{ ...body, marginTop: 8, fontSize: 12 }}>On iPhone, check Settings → Safari → Camera, or open the website settings from Safari’s address bar. In other browsers, open this site’s permissions and set Camera to Allow.</p>}
                <button type="button" style={secondaryButton} onClick={() => void enableCamera()}>Try Again</button>
              </div>
            )}
            {error && <p role="alert" style={alert}>{error}</p>}
            <button type="button" style={{ ...primaryButton, opacity: !token || !consent ? .5 : 1 }} disabled={!token || !consent} onClick={() => void enableCamera()}>
              Continue to Camera
            </button>
            <p style={{ color: '#77716a', fontSize: 10, lineHeight: 1.5, textAlign: 'center', margin: '13px 0 0' }}>Camera access is requested only after you press the button above.</p>
          </>
        )}

        {state === 'camera' && (
          <>
            <p style={body}>Position your face in the frame, then take your picture. The camera turns off immediately after capture.</p>
            {error && <p role="alert" style={alert}>{error}</p>}
            <button type="button" style={primaryButton} onClick={takePhoto}>Take Photo</button>
            <button type="button" style={secondaryButton} onClick={() => { stopCamera(); setState('ready'); }}>Cancel</button>
          </>
        )}

        {(state === 'preview' || state === 'sending') && (
          <>
            <p style={body}>Check that your photo is clear. The camera is off and nothing has been uploaded yet.</p>
            {error && <p role="alert" style={alert}>{error}</p>}
            {uploadMessage && <p role="status" aria-live="polite" style={{ ...body, marginTop: 12 }}>{uploadMessage}</p>}
            <button type="button" style={{ ...primaryButton, opacity: state === 'sending' ? .6 : 1 }} disabled={state === 'sending'} onClick={() => void uploadPhoto()}>
              {state === 'sending' ? 'Uploading…' : 'Confirm & Upload'}
            </button>
            <button type="button" style={secondaryButton} disabled={state === 'sending'} onClick={retakePhoto}>Retake Photo</button>
          </>
        )}

        {state === 'done' && (
          <div role="status" aria-live="polite" style={{ marginTop: 18, padding: 16, borderRadius: 14, background: 'rgba(168,223,189,.07)', border: '1px solid rgba(168,223,189,.2)' }}>
            <p style={{ color: '#a8dfbd', fontSize: 13, fontWeight: 700, margin: 0 }}>Upload successful</p>
            <p style={{ ...body, marginTop: 8 }}>Your photo was submitted for profile verification. You can safely return to Messenger.</p>
            <a href="https://m.me/" style={{ ...primaryButton, display: 'block', boxSizing: 'border-box', textAlign: 'center', textDecoration: 'none' }}>Return to Messenger</a>
          </div>
        )}

        <p style={{ color: '#716d66', fontSize: 10, lineHeight: 1.5, margin: '22px 0 0', textAlign: 'center' }}>
          Secure, single-use link · Expires after 10 minutes · JPEG up to 2 MB
        </p>
      </section>
    </main>
  );
}
