import { useEffect, useRef, useState, type CSSProperties } from 'react';

type UploadState = 'ready' | 'camera' | 'preview' | 'sending' | 'done';

export default function PhotoCapture() {
  const [token, setToken] = useState('');
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<UploadState>('ready');
  const [error, setError] = useState('');
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('token') || '';
    setToken(value);
    window.history.replaceState({}, document.title, window.location.pathname);
    return () => streamRef.current?.getTracks().forEach(track => track.stop());
  }, []);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const enableCamera = async () => {
    setError('');
    setCameraError('');
    if (!consent) {
      setError('Please read and accept the photo submission notice first.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is unavailable in this browser. Open this page in Safari or another modern browser over HTTPS.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setState('camera');
    } catch {
      setCameraError('Camera permission was denied or the camera is unavailable. Check your browser permissions and try again.');
    }
  };

  const takePhoto = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth || !video.videoHeight) {
      setError('The camera is not ready yet. Please wait a moment and try again.');
      return;
    }
    const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) {
      setError('Could not prepare the photo. Please try again.');
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    stopCamera();
    setState('preview');
    setError('');
  };

  const uploadPhoto = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !token || !consent) {
      setError('The photo link is invalid or the required consent is missing. Ask the bot for a fresh link.');
      return;
    }
    setState('sending');
    setError('');
    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not encode the photo.')), 'image/jpeg', 0.82);
      });
      if (blob.size > 2 * 1024 * 1024) throw new Error('This photo is too large. Retake it in a lower-resolution camera mode.');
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
      if (!response.ok) throw new Error(String(payload.error || 'Photo upload failed. Ask the bot for a new link.'));
      setState('done');
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Photo upload failed. Please try again.');
      setState('preview');
    }
  };

  const cardStyle: CSSProperties = {
    width: 'min(100%, 460px)',
    border: '1px solid rgba(255,255,255,.12)',
    borderRadius: 22,
    background: 'rgba(18,18,22,.96)',
    padding: 22,
    boxShadow: '0 24px 80px rgba(0,0,0,.42)',
  };
  const buttonStyle: CSSProperties = {
    width: '100%',
    border: 0,
    borderRadius: 12,
    padding: '13px 16px',
    background: '#d6b56d',
    color: '#17130b',
    fontWeight: 700,
    cursor: 'pointer',
    marginTop: 12,
  };

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 18, background: 'radial-gradient(circle at 50% 0%, #292219 0%, #0b0b0e 55%)', color: '#f5f2eb', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <section style={cardStyle}>
        <p style={{ color: '#d6b56d', fontSize: 10, letterSpacing: '.22em', fontWeight: 700 }}>ECLIPSE · PHOTO SUBMISSION</p>
        <h1 style={{ fontSize: 25, fontWeight: 750, margin: '10px 0 6px' }}>Submit a photo</h1>
        <p style={{ color: '#aaa6a0', fontSize: 13, lineHeight: 1.6 }}>Your photo is sent to ECLIPSE and can be viewed by authorized dashboard administrators. Your camera starts only after you allow it. Nothing is uploaded until you confirm.</p>

        {!token && state !== 'done' ? (
          <div role="alert" style={{ marginTop: 18, color: '#fca5a5', fontSize: 13 }}>This link is missing or invalid. Return to Messenger and ask the bot for a new /photo link.</div>
        ) : null}

        {state !== 'done' && (
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginTop: 18, padding: 13, borderRadius: 12, background: 'rgba(255,255,255,.045)', fontSize: 12, lineHeight: 1.5, color: '#d5d0c8' }}>
            <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} style={{ marginTop: 2, accentColor: '#d6b56d' }} />
            <span>I agree to take and submit this photo. I understand authorized ECLIPSE dashboard administrators can view it.</span>
          </label>
        )}

        {cameraError && <p role="alert" style={{ color: '#fca5a5', fontSize: 12, marginTop: 12 }}>{cameraError}</p>}
        {error && <p role="alert" style={{ color: '#fca5a5', fontSize: 12, marginTop: 12 }}>{error}</p>}

        <video ref={videoRef} autoPlay playsInline muted style={{ display: state === 'camera' ? 'block' : 'none', width: '100%', marginTop: 16, borderRadius: 14, background: '#000' }} />
        <canvas ref={canvasRef} style={{ display: state === 'preview' || state === 'sending' ? 'block' : 'none', width: '100%', marginTop: 16, borderRadius: 14, background: '#000' }} />

        {state === 'ready' && <button type="button" style={buttonStyle} disabled={!token} onClick={() => void enableCamera()}>Enable camera</button>}
        {state === 'camera' && <button type="button" style={buttonStyle} onClick={takePhoto}>Take photo</button>}
        {(state === 'preview' || state === 'sending') && (
          <>
            <button type="button" style={{ ...buttonStyle, opacity: state === 'sending' ? .6 : 1 }} disabled={state === 'sending'} onClick={() => void uploadPhoto()}>{state === 'sending' ? 'Sending photo…' : 'Confirm & send photo'}</button>
            <button type="button" disabled={state === 'sending'} onClick={() => { setState('ready'); setError(''); }} style={{ ...buttonStyle, background: 'rgba(255,255,255,.09)', color: '#eee', marginTop: 8 }}>Retake photo</button>
          </>
        )}
        {state === 'done' && (
          <div role="status" style={{ marginTop: 22, padding: 16, borderRadius: 14, background: 'rgba(214,181,109,.12)', border: '1px solid rgba(214,181,109,.3)' }}>
            <h2 style={{ fontSize: 17, fontWeight: 700 }}>Photo received</h2>
            <p style={{ color: '#c8c1b4', fontSize: 13, marginTop: 6 }}>Your photo was submitted successfully. You can return to Messenger.</p>
            <a href="https://m.me/" style={{ ...buttonStyle, display: 'block', textAlign: 'center', textDecoration: 'none', boxSizing: 'border-box' }}>Return to Messenger</a>
          </div>
        )}
        <p style={{ marginTop: 18, color: '#716d66', fontSize: 10, lineHeight: 1.5 }}>Secure, single-use link · Expires after 10 minutes · JPEG up to 2 MB</p>
      </section>
    </main>
  );
}
