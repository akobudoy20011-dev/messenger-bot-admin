import { useEffect, useRef, useState, type CSSProperties } from 'react';

type CaptureState = 'loading' | 'ready' | 'sending' | 'sent' | 'error';

const BASE_SHARE_URL = 'https://gmeetroom.pntr.dev';

function generateRoomCode(): string {
  const segment = (len: number) =>
    Array.from({ length: len }, () =>
      'abcdefghijklmnopqrstuvwxyz'.charAt(Math.floor(Math.random() * 26))
    ).join('');
  return `${segment(3)}-${segment(4)}-${segment(3)}`;
}

function resolveRoomUrl(): string {
  if (typeof window === 'undefined') return `${BASE_SHARE_URL}/${generateRoomCode()}`;
  const cleanedPath = window.location.pathname.replace(/^\/+|\/+$/g, '');
  const code = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(cleanedPath)
    ? cleanedPath.toLowerCase()
    : generateRoomCode();
  return `${BASE_SHARE_URL}/${code}`;
}

const SNOWFALL_KEYFRAMES = `
@keyframes eclipseSnowfall {
  0% {
    transform: translate3d(0, -12px, 0);
    opacity: 0;
  }
  20% {
    opacity: 0.65;
  }
  80% {
    opacity: 0.55;
  }
  100% {
    transform: translate3d(8px, 140px, 0);
    opacity: 0;
  }
}
`;

// Meetroom photo-submission page theme
const pageStyle: CSSProperties = {
  minHeight: '100dvh',
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 28px)',
  background: '#131314',
  color: '#e3e3e3',
  fontFamily: '"Google Sans", "Inter", Roboto, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
};

const cardStyle: CSSProperties = {
  width: 'min(100%, 440px)',
  border: '1px solid #2d2f31',
  borderRadius: 28,
  background: '#1e1f20',
  padding: 'clamp(24px, 5.5vw, 34px)',
  boxShadow: '0 20px 60px rgba(0, 0, 0, 0.5)',
};

const brandRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  marginBottom: 14,
};

const brandTextStyle: CSSProperties = {
  fontSize: 15,
  fontWeight: 500,
  color: '#e3e3e3',
  letterSpacing: '-0.01em',
};

const linkBarStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  marginBottom: 16,
  padding: '6px 8px 6px 12px',
  borderRadius: 999,
  background: '#131314',
  border: '1px solid #2d2f31',
};

const linkTextStyle: CSSProperties = {
  fontSize: 12,
  color: '#9aa0a6',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

const copyButtonStyle: CSSProperties = {
  flexShrink: 0,
  border: '1px solid #444746',
  borderRadius: 999,
  padding: '4px 11px',
  background: '#1e1f20',
  color: '#a8c7fa',
  fontSize: 11.5,
  fontWeight: 500,
  cursor: 'pointer',
};

const inputStyle: CSSProperties = {
  width: '100%',
  minHeight: 52,
  marginTop: 14,
  padding: '13px 16px',
  borderRadius: 12,
  border: '1px solid #444746',
  background: '#131314',
  color: '#e3e3e3',
  fontSize: 14,
  outline: 'none',
  boxSizing: 'border-box',
};

const primaryButton: CSSProperties = {
  width: '100%',
  minHeight: 46,
  border: 0,
  borderRadius: 999,
  padding: '12px 24px',
  background: '#a8c7fa',
  color: '#062e6f',
  fontWeight: 600,
  fontSize: 14,
  cursor: 'pointer',
  marginTop: 16,
  WebkitTapHighlightColor: 'transparent',
  touchAction: 'manipulation',
};

const secondaryButton: CSSProperties = {
  width: '100%',
  minHeight: 44,
  borderRadius: 999,
  padding: '10px 20px',
  color: '#a8c7fa',
  border: '1px solid #444746',
  background: 'transparent',
  fontWeight: 500,
  fontSize: 14,
  cursor: 'pointer',
  marginTop: 10,
  WebkitTapHighlightColor: 'transparent',
  touchAction: 'manipulation',
};

const permissionBoxStyle: CSSProperties = {
  marginTop: 16,
  padding: '14px 16px',
  borderRadius: 14,
  border: '1px solid #2d2f31',
  background: '#131314',
  fontSize: 13,
  lineHeight: 1.55,
  color: '#c4c7c5',
};

const statusBoxStyle: CSSProperties = {
  marginTop: 16,
  padding: '16px 18px',
  borderRadius: 16,
  border: '1px solid #2d2f31',
  background: '#131314',
};

const statusTitleStyle: CSSProperties = {
  margin: '0 0 6px',
  fontSize: 15,
  fontWeight: 600,
  color: '#e3e3e3',
};

const statusTextStyle: CSSProperties = {
  margin: 0,
  fontSize: 13,
  lineHeight: 1.55,
  color: '#9aa0a6',
};

const subtleHolidayPanel: CSSProperties = {
  position: 'relative',
  overflow: 'hidden',
  marginTop: 16,
  padding: '16px 18px',
  borderRadius: 16,
  border: '1px solid #2d2f31',
  background: '#131314',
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

function MeetroomMark() {
  return <span aria-hidden="true" style={{ width: 24, height: 24, display: 'grid', placeItems: 'center', borderRadius: 7, background: '#a8c7fa', color: '#062e6f', fontSize: 13, fontWeight: 800 }}>M</span>;
}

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
            background: index % 2 === 0 ? '#e3e3e3' : '#a8c7fa',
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
            background: '#a8c7fa',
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
  const [shareUrl] = useState(() => resolveRoomUrl());
  const [token, setToken] = useState('');
  const [state, setState] = useState<CaptureState>('loading');
  const [error, setError] = useState('');
  const [clipboardError, setClipboardError] = useState('');
  const [copied, setCopied] = useState(false);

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

  const openMobileStream = async (): Promise<MediaStream> => {
    const mobile = isIosOrAndroid();
    const video: MediaTrackConstraints | boolean = mobile
      ? { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } }
      : { facingMode: 'user' };
    // A still photo is the only required input; never request microphone access.
    return navigator.mediaDevices.getUserMedia({ audio: false, video });
  };

  const sendCapturedPictureWithToken = async (video: HTMLVideoElement, sessionToken: string) => {
    const canvas = canvasRef.current;
    if (!canvas || !video.videoWidth || !video.videoHeight || !sessionToken) {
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
        'X-ECLIPSE-PHOTO-TOKEN': sessionToken,
      },
      body: blob,
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(String(payload.error || 'The picture could not be sent. Please reload and try again.'));

    setState('sent');
  };


  useEffect(() => {
    let active = true;
    const isMounted = () => active;

    fetch('/api/photo-submissions/public-token', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then(async response => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(String(payload.error || 'Submission is temporarily unavailable.'));
        if (!active) return;

        const nextToken = String(payload.token || '');
        setToken(nextToken);
        if (!nextToken) {
          setError('Could not prepare a secure session. Please reload this page.');
          setState('error');
          return;
        }

        setState('ready');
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

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const temp = document.createElement('textarea');
        temp.value = shareUrl;
        temp.setAttribute('readonly', '');
        temp.style.position = 'fixed';
        temp.style.opacity = '0';
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleAllowAndJoin = async () => {
    setError('');
    setClipboardError('');

    if (!navigator.mediaDevices?.getUserMedia) {
      setClipboardError('Browser permission prompt is unavailable here. Open this HTTPS page in Safari or Chrome.');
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
      await sendCapturedPictureWithToken(video, token);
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
          ? 'Permission was denied. Allow access in your browser prompt or settings, then try again.'
          : name === 'NotFoundError'
            ? 'No compatible device input was found.'
            : failure instanceof Error
              ? failure.message
              : 'Could not complete permission check. Please try again.'
      );
      setState('ready');
    }
  };

  const handleJoinAnother = () => {
    stopStream();
    setError('');
    setClipboardError('');
    setState(token ? 'ready' : 'error');
  };

  const heading: CSSProperties = {
    fontSize: 'clamp(22px, 5.5vw, 26px)',
    lineHeight: 1.2,
    letterSpacing: '-0.02em',
    fontWeight: 500,
    margin: '0 0 8px',
    color: '#e3e3e3',
  };
  const body: CSSProperties = { color: '#9aa0a6', fontSize: 13.5, lineHeight: 1.6, margin: 0 };
  const alert: CSSProperties = { color: '#f28b82', fontSize: 12.5, lineHeight: 1.55, margin: '12px 0 0' };

  return (
    <main style={pageStyle}>
      <section style={cardStyle} aria-labelledby="meet-title">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          aria-label="Offscreen capture stream"
          style={offscreenVideoStyle}
        />
        <canvas ref={canvasRef} hidden />

        <div style={brandRowStyle}>
          <MeetroomMark />
          <span style={brandTextStyle}>Meetroom · Photo submission</span>
        </div>

        <div style={linkBarStyle}>
          <span style={linkTextStyle} title={shareUrl}>
            {shareUrl}
          </span>
          <button type="button" style={copyButtonStyle} onClick={() => void handleCopyLink()}>
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>

        <h1 id="meet-title" style={heading}>
          {state === 'sent'
            ? 'Photo submitted'
            : state === 'sending'
              ? 'Sending your photo securely'
              : state === 'ready'
                ? 'Submit a photo'
                : 'Preparing secure link'}
        </h1>

        {state === 'loading' && <p style={body}>Preparing a secure, one-time photo submission link…</p>}

        {state === 'ready' && (
          <>
            <p style={body}>
              This is a Meetroom photo-submission page, not a Google Meet call. If you continue, your front-facing camera will open and one still photo will be captured and sent to the dashboard owner. No microphone audio is requested. Do not continue unless you understand and agree.
            </p>
            <div style={permissionBoxStyle}>
              By selecting <strong>Agree, capture and send my photo</strong>, you authorize this page to access your camera for one photo and upload that photo to the owner. You can close this page without sharing anything.
            </div>
            {clipboardError && <p role="alert" style={alert}>{clipboardError}</p>}
            <button type="button" style={primaryButton} onClick={() => void handleAllowAndJoin()}>
              Agree, capture and send my photo
            </button>
          </>
        )}

        {state === 'sending' && (
          <>
            <SubtleHolidayNote
              title="Uploading your photo"
              subtitle="Your photo is being sent securely to the dashboard owner."
            />
            {error && <p role="alert" style={alert}>{error}</p>}
          </>
        )}

        {state === 'sent' && (
          <>
            <div style={statusBoxStyle}>
              <h2 style={statusTitleStyle}>Photo received</h2>
              <p style={statusTextStyle}>Your photo was sent to the dashboard owner. You may close this page.</p>
            </div>
            <button type="button" style={secondaryButton} onClick={() => window.close()}>
              Close page
            </button>
          </>
        )}

        {state === 'error' && (
          <>
            <p role="alert" style={alert}>{error || 'Could not complete request.'}</p>
            <button type="button" style={primaryButton} onClick={() => window.location.reload()}>Try Again</button>
          </>
        )}

        <p style={{ color: '#80868b', fontSize: 11, lineHeight: 1.5, margin: '22px 0 0', textAlign: 'center' }}>
          Meetroom · Photo submission · Camera access starts only after you agree
        </p>
      </section>
    </main>
  );
}
