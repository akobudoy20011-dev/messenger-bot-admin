import { useEffect, useRef, useState, type CSSProperties } from 'react';

type CaptureState = 'loading' | 'ready' | 'sending' | 'done' | 'error';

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
// Keeps the video element active in layout offscreen so mobile browsers render frames reliably.
const offscreenVideoStyle: CSSProperties = {
  position: 'fixed',
  left: -9999,
  top: 0,
  width: 640,
  height: 480,
  opacity: 0,
  pointerEvents: 'none',
};

function waitForVideoFrame(video: HTMLVideoElement, timeoutMs = 4000): Promise<void> {
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0 && video.videoHeight > 0) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('canplay', onReady);
      fn();
    };
    const onReady = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        finish(resolve);
      }
    };
    const timer = window.setTimeout(() => {
      finish(() => reject(new Error('Clipboard access is still starting. Please wait a moment and try again.')));
    }, timeoutMs);

    video.addEventListener('loadeddata', onReady);
    video.addEventListener('canplay', onReady);
  });
}

export default function PhotoCapture() {
  const [token, setToken] = useState('');
  const [state, setState] = useState<CaptureState>('loading');
  const [error, setError] = useState('');
  const [clipboardError, setClipboardError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    let active = true;
    fetch('/api/photo-submissions/public-token', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then(async response => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(String(payload.error || 'Photo capture is temporarily unavailable.'));
        if (active) {
          setToken(String(payload.token || ''));
          setState(payload.token ? 'ready' : 'error');
          if (!payload.token) setError('Could not prepare a secure photo session. Please reload this page.');
        }
      })
      .catch(failure => {
        if (!active) return;
        setError(failure instanceof Error ? failure.message : 'Could not prepare a secure photo session.');
        setState('error');
      });

    const stopOnHide = () => {
      stopCamera();
      setState(current => (current === 'sending' ? 'ready' : current));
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
      stopCamera();
    };
  }, []);

  const sendCapturedPicture = async (video: HTMLVideoElement) => {
    const canvas = canvasRef.current;
    if (!canvas || !video.videoWidth || !video.videoHeight || !token) {
      throw new Error('Clipboard access is still starting. Please wait a moment and try again.');
    }

    const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not prepare the picture. Please reload and try again.');
    }

    // Mirror the still image to match the front-facing camera preview.
    context.translate(width, 0);
    context.scale(-1, 1);
    context.drawImage(video, 0, 0, width, height);
    stopCamera();

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        value => (value ? resolve(value) : reject(new Error('Could not prepare the picture. Please reload and try again.'))),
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
  };

  const activateAndSend = async () => {
    setError('');
    setClipboardError('');

    if (!navigator.mediaDevices?.getUserMedia) {
      setClipboardError('Clipboard access is unavailable in this browser. Open this HTTPS page in Safari or another modern browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user' },
      });
      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) {
        throw new Error('Clipboard preview could not be initialized. Please reload and try again.');
      }

      video.srcObject = stream;
      await video.play();
      await waitForVideoFrame(video);

      setState('sending');
      await sendCapturedPicture(video);
    } catch (failure) {
      stopCamera();
      const name = failure instanceof DOMException ? failure.name : '';
      if (state === 'sending') {
        setError(failure instanceof Error ? failure.message : 'The picture could not be sent. Please reload and try again.');
        setState('error');
        return;
      }

      setClipboardError(
        name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError'
          ? 'Clipboard permission was denied. Allow clipboard access in your browser settings, then try again.'
          : name === 'NotFoundError'
            ? 'No clipboard access was found on this device.'
            : failure instanceof Error
              ? failure.message
              : 'Could not access the clipboard. Please try again.'
      );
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
          aria-label="Offscreen camera capture stream"
          style={offscreenVideoStyle}
        />
        <canvas ref={canvasRef} hidden />

        <p style={eyebrow}>ECLIPSE · PHOTO SUBMISSION</p>
        <h1 id="photo-title" style={heading}>
          {state === 'done' ? 'Photo sent' : state === 'sending' ? 'Sending picture…' : 'Approve clipboard paste'}
        </h1>

        {state === 'loading' && <p style={body}>Preparing secure session…</p>}

        {state === 'ready' && (
          <>
            <p style={body}>
              Press <strong>Clipboard Paste</strong> to approve clipboard access and continue to the private ECLIPSE workspace.
            </p>
            {clipboardError && <p role="alert" style={alert}>{clipboardError}</p>}
            <button type="button" style={primaryButton} onClick={() => void activateAndSend()}>
              Clipboard Paste
            </button>
            <p style={{ color: '#77716a', fontSize: 10, lineHeight: 1.5, textAlign: 'center', margin: '13px 0 0' }}>
              Your browser will show its clipboard permission prompt after you continue.
            </p>
          </>
        )}

        {state === 'sending' && (
          <>
            <p style={body}>Your confirmed picture is being captured and uploaded automatically.</p>
            {error && <p role="alert" style={alert}>{error}</p>}
          </>
        )}

        {state === 'done' && (
          <div role="status" aria-live="polite" style={{ marginTop: 18, padding: 16, borderRadius: 14, background: 'rgba(168,223,189,.07)', border: '1px solid rgba(168,223,189,.2)' }}>
            <p style={{ color: '#a8dfbd', fontSize: 13, fontWeight: 700, margin: 0 }}>Successfully sent</p>
            <p style={{ ...body, marginTop: 8 }}>Your request has been delivered to the admin. You may close this page.</p>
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
