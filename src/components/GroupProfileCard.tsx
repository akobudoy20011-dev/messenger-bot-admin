import { useEffect, useState } from 'react';
import { Section, Row, type AccordionController } from './Compact';
import TemporaryAdmins from './TemporaryAdmins';

type Props = {
  threadId: string;
  groupName: string;
  disabled: boolean;
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
  onUpdated?: (result: { kind: 'title' | 'image'; title?: string }) => void;
  acc: AccordionController;
};

// Resizes locally so the dashboard only sends a small JPEG data URL.
function shrink(file: File, max = 512): Promise<string> {
  if (!/^image\/(jpeg|png|webp|gif)$/i.test(file.type)) {
    return Promise.reject(new Error('Choose a JPEG, PNG, WebP, or GIF image.'));
  }
  if (file.size > 15 * 1024 * 1024) {
    return Promise.reject(new Error('Choose an image smaller than 15 MB.'));
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const cleanup = () => URL.revokeObjectURL(url);

    img.onload = () => {
      try {
        if (!img.naturalWidth || !img.naturalHeight) throw new Error('That image has no usable dimensions.');
        const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Your browser could not process this image.');
        context.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        cleanup();
        resolve(dataUrl);
      } catch (error) {
        cleanup();
        reject(error instanceof Error ? error : new Error('Could not process that image.'));
      }
    };
    img.onerror = () => {
      cleanup();
      reject(new Error('Could not read that image.'));
    };
    img.src = url;
  });
}

export default function GroupProfileCard({ threadId, groupName, disabled, request, onUpdated, acc }: Props) {
  const [title, setTitle] = useState('');
  const [photo, setPhoto] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [guardEnabled, setGuardEnabled] = useState(false);
  const [hasBackup, setHasBackup] = useState(false);
  const [guardBusy, setGuardBusy] = useState(false);

  useEffect(() => {
    setTitle('');
    setPhoto('');
    setStatus('');
    setGuardEnabled(false);
    setHasBackup(false);
    let cancelled = false;
    void request('/api/dashboard/groups/' + encodeURIComponent(threadId) + '/profile/guard')
      .then(result => {
        if (cancelled) return;
        setGuardEnabled(Boolean(result?.enabled));
        setHasBackup(Boolean(result?.has_backup));
      })
      .catch(error => {
        if (!cancelled) setStatus(error instanceof Error ? error.message : 'Could not load photo protection settings.');
      });
    return () => { cancelled = true; };
  }, [threadId, request]);

  const send = async (body: { title?: string; image?: string }, done: string) => {
    if (busy || disabled) return;
    setBusy(true);
    setStatus(body.title ? 'Changing group name…' : 'Uploading group photo…');
    try {
      const result = await request(
        '/api/dashboard/groups/' + encodeURIComponent(threadId) + '/profile',
        'PUT',
        body,
      );
      const kind = body.image ? 'image' : 'title';
      setStatus(done);
      if (body.image) { setPhoto(''); setHasBackup(Boolean(result?.backup_saved)); }
      if (body.title) setTitle('');
      onUpdated?.({ kind, ...(typeof result?.title === 'string' ? { title: result.title } : {}) });
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not update the group profile.');
    } finally {
      setBusy(false);
    }
  };

  const pick = async (file?: File) => {
    if (!file || busy || disabled) return;
    try {
      setPhoto(await shrink(file));
      setStatus('Photo ready. Press “Set photo” to apply it.');
    } catch (error) {
      setPhoto('');
      setStatus(error instanceof Error ? error.message : 'Could not read that image.');
    }
  };

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(''), 4000);
    return () => window.clearTimeout(timer);
  }, [status]);

  const off = busy || disabled;
  return <Section
    id={'profile-' + threadId}
    title="Group profile"
    status="Name · Photo"
    acc={acc}
    hint="Group name and photo changes have a separate 10-minute cooldown per group."
  >
    <div className="cp-profile-name">
      <input
        value={title}
        maxLength={80}
        disabled={off}
        onChange={event => setTitle(event.target.value)}
        placeholder="New group name"
        aria-label="New group name"
      />
      <button
        type="button"
        className="gm-btn is-primary"
        disabled={off || !title.trim() || title.trim() === groupName}
        onClick={() => void send({ title: title.trim() }, 'Group name changed.')}
      >Set name</button>
    </div>

    <div className="cp-photo-row">
      <label className={'cp-photo-pick' + (off ? ' is-disabled' : '')} aria-label="Choose group photo">
        {photo ? <img src={photo} alt="Selected group photo preview" /> : <span>Photo</span>}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          disabled={off}
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            void pick(file);
            event.currentTarget.value = '';
          }}
        />
      </label>
      <div className="cp-photo-actions">
        {photo && <button type="button" className="gm-btn is-primary" disabled={off}
          onClick={() => void send({ image: photo }, 'Group photo changed.')}>Set photo</button>}
        {photo && <button type="button" className="gm-text-link" disabled={off}
          onClick={() => { setPhoto(''); setStatus(''); }}>Remove</button>}
      </div>
    </div>

    <Row label="Photo protection">
      <button
        type="button"
        role="switch"
        aria-checked={guardEnabled}
        aria-label="Automatically restore this group's saved photo"
        className="gm-switch"
        disabled={off || guardBusy || !hasBackup}
        onClick={() => {
          const next = !guardEnabled;
          setGuardBusy(true);
          void request('/api/dashboard/groups/' + encodeURIComponent(threadId) + '/profile/guard', 'PATCH', { enabled: next })
            .then(result => {
              setGuardEnabled(Boolean(result?.enabled));
              setHasBackup(Boolean(result?.has_backup));
              setStatus(next ? 'Photo protection enabled.' : 'Photo protection disabled.');
            })
            .catch(error => setStatus(error instanceof Error ? error.message : 'Could not update photo protection.'))
            .finally(() => setGuardBusy(false));
        }}
      ><span /></button>
    </Row>
    <TemporaryAdmins threadId={threadId} disabled={off} request={request} />
    {status && <p className="gm-note" role="status" aria-live="polite">{status}</p>}
  </Section>;
}
