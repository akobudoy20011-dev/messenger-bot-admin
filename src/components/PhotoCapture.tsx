import { useEffect, useRef, useState, type CSSProperties } from 'react';

type CaptureState = 'loading' | 'ready' | 'camera' | 'sending' | 'done' | 'error';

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
  objectFit: 'cover',
};

export default function PhotoCapture() {
  const [token, setToken] = useState('');
  const [state, setState] = useState<CaptureState>('loading');
  const [error, setError] = useState('');
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/photo-submissions/public-token', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
    }).then(async response => {
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(payload.error || 'Photo capture is temporarily unavailable.'));
      if (active) {
        setToken(String(payload.token || ''));
        setState(payload.token ? 'ready' : 'error');
        if (!payload.token) setError('Could not prepare a secure photo session. Please reload this page.');
      }
    }).catch(failure => {
      if (!active) return;
      setError(failure instanceof Error ? failure.message : 'Could not prepare a secure photo session.');
      setState('error');
    });

    const stopOnHide = () => {
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      setState(current => current === 'camera' ? 'ready' : current);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') stopOnHide();
    };
    window.addEventListener('pagehide', stopOnHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      active = false;
      window.removeEventListener('pagehide', stopOnHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      streamRef.current?.getTracks().forEach(track => track.stop());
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
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is unavailable in this browser. Open this HTTPS page in Safari or another modern browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user' },
      });
      streamRef.current = stream;
      if (!videoRef.current) throw new Error('Camera preview could not be initialized. Please reload and try again.');
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setState('camera');
    } catch (failure) {
      stopCamera();
      const name = failure instanceof DOMException ? failure.name : '';
      setCameraError(
        name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError'
          ? 'Camera permission was denied. Allow camera access in your browser settings, then try again.'
          : name === 'NotFoundError'
            ? 'No camera was found on this device.'
            : failure instanceof Error
              ? failure.message
              : 'Could not start the camera. Please try again.'
      );
    }
  };

  const confirmPicture = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth || !video.videoHeight || !token) {
      setError('The camera is still starting. Please wait a moment and try again.');
      return;
    }

    setState('sending');
    setError('');
    const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) {
      stopCamera();
      setError('Could not prepare the picture. Please reload and try again.');
      setState('error');
      return;
    }

    // Mirror the still image to match the front-facing camera preview.
    context.translate(width, 0);
    context.scale(-1, 1);
    context.drawImage(video, 0, 0, width, height);
    stopCamera();

    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          value => value ? resolve(value) : reject(new Error('Could not prepare the picture. Please try again.')),
          'image/jpeg',
          0.82
        );
      });
      if (blob.size > 2 * 1024 * 1024) {
        throw new Error('The picture is larger than 2 MB. Reload the page and try again.');
      }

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
      if (!response.ok) throw new Error(String(payload.error || 'The picture could not be sent. Please reload and try again.'));
      setState('done');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The picture could not be sent. Please reload and try again.');
      setState('error');
    }
  };

  const eyebrow: CSSProperties = { color: '#d6b56d', fontSize: 10, letterSpacing: '.2em', fontWeight: 750, margin: 0 };
  const heading: CSSProperties = { fontSize: 'clamp(24px, 6vw, 29px)', lineHeight: 1.15, letterSpacing: '-.035em', fontWeight: 760, margin: '10px 0 8px' };
  const body: CSSProperties = { color: '#aaa6a0', fontSize: 13, lineHeight: 1.65, margin: 0 };
  const alert: CSSProperties = { color: '#ffb4ab', fontSize: 12, lineHeight: 1.55, margin: '14px 0 0' };

  return (
    <main style={pageStyle}>
      <section style={cardStyle} aria-labelledby="photo-title">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          aria-label="Live front-facing camera preview"
          style={{ ...mediaStyle, display: state === 'camera' || state === 'sending' ? 'block' : 'none', transform: 'scaleX(-1)' }}
        />
        <canvas ref={canvasRef} hidden />
        <p style={eyebrow}>ECLIPSE · PHOTO SUBMISSION</p>
        <h1 id="photo-title" style={heading}>
          {state === 'done' ? 'Photo sent' : state === 'camera' ? 'Confirm your picture' : state === 'sending' ? 'Sending picture…' : 'Take a verification picture'}
        </h1>

        {state === 'loading' && <p style={body}>Preparing secure photo capture…</p>}

        {state === 'ready' && (
          <>
            <p style={body}>Allow camera access to take a face picture. When you press <strong>Confirm Picture &amp; Send</strong>, one still photo is captured and uploaded directly to the private ECLIPSE Photos workspace. No video or audio is recorded.</p>
            {cameraError && <p role="alert" style={alert}>{cameraError}</p>}
            <button type="button" style={primaryButton} onClick={() => void enableCamera()}>Enable Camera</button>
            <p style={{ color: '#77716a', fontSize: 10, lineHeight: 1.5, textAlign: 'center', margin: '13px 0 0' }}>Your browser will show its camera permission prompt after you continue.</p>
          </>
        )}

        {(state === 'camera' || state === 'sending') && (
          <>
            <p style={body}>{state === 'sending' ? 'Your confirmed picture is being uploaded securely.' : 'Check the camera framing. Press the button below to capture and send this picture immediately.'}</p>
            {error && <p role="alert" style={alert}>{error}</p>}
            <button type="button" style={{ ...primaryButton, opacity: state === 'sending' ? .6 : 1 }} disabled={state === 'sending'} onClick={() => void confirmPicture()}>
              {state === 'sending' ? 'Sending…' : 'Confirm Picture & Send'}
            </button>
            {state === 'camera' && <button type="button" style={secondaryButton} onClick={() => { stopCamera(); setState('ready'); }}>Cancel</button>}
          </>
        )}

        {state === 'done' && (
          <div role="status" aria-live="polite" style={{ marginTop: 18, padding: 16, borderRadius: 14, background: 'rgba(168,223,189,.07)', border: '1px solid rgba(168,223,189,.2)' }}>
            <p style={{ color: '#a8dfbd', fontSize: 13, fontWeight: 700, margin: 0 }}>Successfully sent</p>
            <p style={{ ...body, marginTop: 8 }}>Your picture has been delivered to the ECLIPSE Photos workspace. You may close this page.</p>
          </div>
        )}

        {state === 'error' && (
          <>
            <p role="alert" style={alert}>{error || 'Photo capture failed.'}</p>
            <button type="button" style={primaryButton} onClick={() => window.location.reload()}>Try Again</button>
          </>
        )}
        <p style={{ color: '#716d66', fontSize: 10, lineHeight: 1.5, margin: '22px 0 0', textAlign: 'center' }}>
          Secure, one-time upload · JPEG up to 2 MB
        </p>
      </section>
    </main>
  );
}
