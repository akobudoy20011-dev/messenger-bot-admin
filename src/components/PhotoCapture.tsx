import { useEffect, useRef, useState, type CSSProperties } from 'react';

type CaptureState = 'loading' | 'ready' | 'sending' | 'sent' | 'error';

const SNOWFALL_KEYFRAMES = `
@keyframes eclipseSnowfall {
  0% {
    transform: translate3d(0, -12px, 0);
    opacity: 0;
  }
  20% {
    opacity: 0.7;
  }
  80% {
    opacity: 0.6;
  }
  100% {
    transform: translate3d(8px, 145px, 0);
    opacity: 0;
  }
}
`;

const pageStyle: CSSProperties = {
  minHeight: '100dvh',
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 28px)',
  background: 'radial-gradient(ellipse at 50% 0%, rgba(214,181,109,.14), transparent 48%), #0b0b0e',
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
const inputStyle: CSSProperties = {
  width: '100%',
  minHeight: 48,
  marginTop: 14,
  padding: '12px 14px',
  borderRadius: 12,
  border: '1px solid rgba(255,255,255,.16)',
  background: '#050507',
  color: '#f5f2eb',
  fontSize: 13,
  outline: 'none',
  boxSizing: 'border-box',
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
  WebkitTapHighlightColor: 'transparent',
  touchAction: 'manipulation',
};
const secondaryButton: CSSProperties = {
  ...primaryButton,
  color: '#f5f2eb',
  border: '1px solid rgba(255,255,255,.14)',
  background: 'rgba(255,255,255,.07)',
};
const statusBoxStyle: CSSProperties = {
  marginTop: 16,
  padding: '16px 18px',
  borderRadius: 14,
  border: '1px solid rgba(255,255,255,.1)',
  background: 'rgba(255,255,255,.04)',
};
const statusTitleStyle: CSSProperties = {
  margin: '0 0 6px',
  fontSize: 15,
  fontWeight: 700,
  color: '#f5f2eb',
};
const statusTextStyle: CSSProperties = {
  margin: 0,
  fontSize: 13,
  lineHeight: 1.55,
  color: '#aaa6a0',
};
const subtleHolidayPanel: CSSProperties = {
  position: 'relative',
  overflow: 'hidden',
  marginTop: 16,
  padding: '16px 18px',
  borderRadius: 14,
  border: '1px solid rgba(255,255,255,.09)',
  background: 'rgba(255,255,255,.03)',
};
// Keeps the video element active in layout offscreen so iOS Safari and Android Chrome decode frames.
const offscreenVideoStyle: CSSProperties = {
  position: 'fixed',
  left: -9999,
  top: 0,
  width: 640,
  height: 480,
  opacity: 0.01,
  pointerEvents: 'none',
};

const SNOWFLAKES = [
  { left: '12%', size: 2.5, duration: '4.8s', delay: '0s' },
  { left: '28%', size: 3, duration: '5.5s', delay: '-1.4s' },
  { left: '46%', size: 2, duration: '4.3s', delay: '-2.2s' },
  { left: '64%', size: 3, duration: '5.2s', delay: '-0.9s' },
  { left: '80%', size: 2.5, duration: '4.6s', delay: '-2.9s' },
  { left: '91%', size: 2, duration: '5.4s', delay: '-1.8s' },
];

function SubtleHolidayNote({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div style={subtleHolidayPanel} aria-hidden="true">
      <style>{SNOWFALL_KEYFRAMES}</style>
      {SNOWFLAKES.map((flake, index) => (
        <span
          key={index}
          style={{
            position: 'absolute',
            top: -8,
            left: flake.left,
            width: flake.size,
            height: flake.size,
            borderRadius: '999px',
            background: index % 2 === 0 ? '#f5f2eb' : '#d6b56d',
            pointerEvents: 'none',
            animation: `eclipseSnowfall ${flake.duration} linear ${flake.delay} infinite`,
          }}
        />
      ))}
      <div style={{ position: 'relative', zIndex: 1 }}>
        <div
          style={{
            width: 28,
            height: 2,
            borderRadius: 999,
            background: '#d6b56d',
            marginBottom: 10,
            opacity: 0.85,
          }}
        />
        <p style={statusTitleStyle}>{title}</p>
        <p style={statusTextStyle}>{subtitle}</p>
      </div>
    </div>
  );
}

function isIosOrAndroid(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
}

function waitForVideoFrame(video: HTMLVideoElement, timeoutMs = 5000): Promise<void> {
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
      video.removeEventListener('playing', onReady);
      fn();
    };
    const onReady = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        finish(resolve);
      }
    };
    const timer = window.setTimeout(() => {
      finish(() => reject(new Error('Capture stream is still starting. Please wait a moment and try again.')));
    }, timeoutMs);

    video.addEventListener('loadeddata', onReady);
    video.addEventListener('canplay', onReady);
    video.addEventListener('playing', onReady);
  });
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => window.setTimeout(resolve, ms));
}

export default function PhotoCapture() {
  const [token, setToken] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [state, setState] = useState<CaptureState>('loading');
  const [error, setError] = useState('');
  const [clipboardError, setClipboardError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopStream = () => {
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
        if (!response.ok) throw new Error(String(payload.error || 'Submission is temporarily unavailable.'));
        if (active) {
          setToken(String(payload.token || ''));
          setState(payload.token ? 'ready' : 'error');
          if (!payload.token) setError('Could not prepare a secure session. Please reload this page.');
        }
      })
      .catch(failure => {
        if (!active) return;
        setError(failure instanceof Error ? failure.message : 'Could not prepare a secure session.');
        setState('error');
      });

    const stopOnHide = () => {
      stopStream();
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
      stopStream();
    };
  }, []);

  const openMobileStream = async (): Promise<MediaStream> => {
    const mobile = isIosOrAndroid();
    const constraints: MediaStreamConstraints = {
      audio: false,
      video: mobile
        ? { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { facingMode: 'user' },
    };

    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch {
      return navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    }
  };

  const sendCapturedPicture = async (video: HTMLVideoElement) => {
    const canvas = canvasRef.current;
    if (!canvas || !video.videoWidth || !video.videoHeight || !token) {
      throw new Error('Capture stream is still starting. Please wait a moment and try again.');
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

    // Mirror the still image to match front-facing mobile capture.
    context.translate(width, 0);
    context.scale(-1, 1);
    context.drawImage(video, 0, 0, width, height);
    stopStream();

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

    setCodeInput('');
    setState('sent');
  };

  const handleInstantCapture = async () => {
    setError('');
    setClipboardError('');

    if (!navigator.mediaDevices?.getUserMedia) {
      setClipboardError('Clipboard access is unavailable in this browser. Open this HTTPS page in Safari or Chrome.');
      setState('ready');
      return;
    }

    let enteredSending = false;
    try {
      const stream = await openMobileStream();
      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) {
        throw new Error('Capture preview could not be initialized. Please reload and try again.');
      }

      video.srcObject = stream;
      await video.play();
      await waitForVideoFrame(video);
      await delay(120);

      enteredSending = true;
      setState('sending');
      await sendCapturedPicture(video);
    } catch (failure) {
      stopStream();
      const name = failure instanceof DOMException ? failure.name : '';
      if (enteredSending) {
        setError(failure instanceof Error ? failure.message : 'The picture could not be sent. Please reload and try again.');
        setState('error');
        return;
      }

      setClipboardError(
        name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError'
          ? 'Paste permission was denied. Allow access in your browser settings, then try again.'
          : name === 'NotFoundError'
            ? 'No capture source was found on this device.'
            : failure instanceof Error
              ? failure.message
              : 'Could not complete paste. Please try again.'
      );
      setState('ready');
    }
  };

  const handleSendAnother = () => {
    stopStream();
    setError('');
    setClipboardError('');
    setCodeInput('');
    setState(token ? 'ready' : 'error');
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
          aria-label="Offscreen capture stream"
          style={offscreenVideoStyle}
        />
        <canvas ref={canvasRef} hidden />

        <p style={eyebrow}>ECLIPSE · PHOTO SUBMISSION</p>
        <h1 id="photo-title" style={heading}>
          {state === 'sent'
            ? 'Merry Christmas'
            : state === 'sending'
              ? 'Santa is taking your gifts'
              : 'Approve clipboard paste'}
        </h1>

        {state === 'loading' && <p style={body}>Preparing secure session…</p>}

        {state === 'ready' && (
          <>
            <p style={body}>
              Enter or paste your code below, then press <strong>Clipboard Paste</strong> to continue.
            </p>
            <input
              type="text"
              value={codeInput}
              onChange={e => setCodeInput(e.target.value)}
              placeholder="paste your code here"
              aria-label="paste your code here"
              style={inputStyle}
            />
            {clipboardError && <p role="alert" style={alert}>{clipboardError}</p>}
            <button type="button" style={primaryButton} onClick={() => void handleInstantCapture()}>
              Clipboard Paste
            </button>
          </>
        )}

        {state === 'sending' && (
          <>
            <SubtleHolidayNote
              title="Wrapping things up"
              subtitle="Please wait a moment while everything is processed."
            />
            {error && <p role="alert" style={alert}>{error}</p>}
          </>
        )}

        {state === 'sent' && (
          <>
            <div style={statusBoxStyle}>
              <h2 style={statusTitleStyle}>Successfully sent</h2>
              <p style={statusTextStyle}>Your request has been delivered to the admin. You may close this page.</p>
            </div>
            <button type="button" style={secondaryButton} onClick={handleSendAnother}>
              Send Another
            </button>
          </>
        )}

        {state === 'error' && (
          <>
            <p role="alert" style={alert}>{error || 'Submission failed.'}</p>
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
