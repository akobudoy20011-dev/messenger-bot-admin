import { useEffect, useState } from 'react';
import { Section, Row, useOneOpen, type AccordionController } from './Compact';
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
  // Keep nested accordion state separate so opening Lock GC name does not close its parent.
  const nameLockAcc = useOneOpen();
  const targetedLaughAcc = useOneOpen();
  const [title, setTitle] = useState('');
  const [photo, setPhoto] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [guardEnabled, setGuardEnabled] = useState(false);
  const [hasBackup, setHasBackup] = useState(false);
  const [guardBusy, setGuardBusy] = useState(false);
  const [nameLockEnabled, setNameLockEnabled] = useState(false);
  const [nameLockMode, setNameLockMode] = useState<'normal' | 'cycle'>('normal');
  const [cycleNames, setCycleNames] = useState<string[]>(Array.from({ length: 10 }, () => ''));
  const [cycleIntervalMs, setCycleIntervalMs] = useState(9000);
  const [nameLockBusy, setNameLockBusy] = useState(false);
  const [targetLaughEnabled, setTargetLaughEnabled] = useState(false);
  const [targetLaughMemberId, setTargetLaughMemberId] = useState("");
  const [targetLaughMemberName, setTargetLaughMemberName] = useState("");
  const [targetLaughMembers, setTargetLaughMembers] = useState<Array<{ user_id: string; name: string }>>([]);
  const [targetLaughBusy, setTargetLaughBusy] = useState(false);

  useEffect(() => {
    setTitle('');
    setPhoto('');
    setStatus('');
    setGuardEnabled(false);
    setHasBackup(false);
    setCycleIntervalMs(9000);
    setTargetLaughEnabled(false);
    setTargetLaughMemberId("");
    setTargetLaughMemberName("");
    setTargetLaughMembers([]);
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
    void request('/api/dashboard/groups/' + encodeURIComponent(threadId) + '/profile/name-lock')
      .then(result => {
        if (cancelled) return;
        setNameLockEnabled(Boolean(result?.enabled));
        setNameLockMode(result?.mode === 'cycle' ? 'cycle' : 'normal');
        setCycleIntervalMs(Number(result?.interval_ms) || 9000);
        if (Array.isArray(result?.names)) {
          setCycleNames(Array.from({ length: 10 }, (_, index) => String(result.names[index] || '')));
        }
      })
      .catch(error => {
        if (!cancelled) setStatus(error instanceof Error ? error.message : 'Could not load GC name-lock settings.');
      });
    void request('/api/dashboard/groups/' + encodeURIComponent(threadId) + '/profile/targeted-laugh')
      .then(result => {
        if (cancelled) return;
        setTargetLaughEnabled(Boolean(result?.enabled));
        setTargetLaughMemberId(String(result?.target_user_id || ""));
        setTargetLaughMemberName(String(result?.target_name || ""));
      })
      .catch(error => {
        if (!cancelled) setStatus(error instanceof Error ? error.message : 'Could not load targeted laugh settings.');
      });
    void request('/api/dashboard/groups/' + encodeURIComponent(threadId) + '/members')
      .then(result => {
        if (cancelled) return;
        setTargetLaughMembers(Array.isArray(result?.members)
          ? result.members.map((member: any) => ({ user_id: String(member?.user_id || ""), name: String(member?.name || "Unnamed member") }))
              .filter((member: { user_id: string; name: string }) => /^\d{6,32}$/.test(member.user_id))
          : []);
      })
      .catch(error => {
        if (!cancelled) setStatus(error instanceof Error ? error.message : 'Could not load this group’s members.');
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

  const saveNameLock = async () => {
    if (nameLockBusy || disabled) return;
    const cleanNames = cycleNames.map(name => name.trim());
    if (nameLockMode === 'cycle' && (cleanNames.length !== 10 || cleanNames.some(name => !name || name.length > 80))) {
      setStatus('Enter all 10 group names. Each name must be 1–80 characters.');
      return;
    }
    setNameLockBusy(true);
    setStatus('Saving GC name-lock settings…');
    try {
      const result = await request(
        '/api/dashboard/groups/' + encodeURIComponent(threadId) + '/profile/name-lock',
        'PATCH',
        { enabled: nameLockEnabled, mode: nameLockMode, names: cleanNames, interval_ms: cycleIntervalMs },
      );
      setNameLockEnabled(Boolean(result?.enabled));
      setNameLockMode(result?.mode === 'cycle' ? 'cycle' : 'normal');
      setCycleIntervalMs(Number(result?.interval_ms) || cycleIntervalMs);
      setStatus(nameLockEnabled ? (nameLockMode === 'cycle' ? 'Cycling Lock saved for this group.' : 'Normal Lock saved for this group.') : 'GC name lock disabled for this group.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save GC name-lock settings.');
    } finally {
      setNameLockBusy(false);
    }
  };

  const saveTargetedLaugh = async () => {
    if (targetLaughBusy || disabled) return;
    if (targetLaughEnabled && !/^\d{6,32}$/.test(targetLaughMemberId)) {
      setStatus('Choose a member from this group before enabling targeted laugh.');
      return;
    }
    setTargetLaughBusy(true);
    setStatus('Saving targeted laugh settings…');
    try {
      const result = await request(
        '/api/dashboard/groups/' + encodeURIComponent(threadId) + '/profile/targeted-laugh',
        'PATCH',
        { enabled: targetLaughEnabled, target_user_id: targetLaughMemberId, target_name: targetLaughMemberName },
      );
      setTargetLaughEnabled(Boolean(result?.enabled));
      setTargetLaughMemberId(String(result?.target_user_id || ''));
      setTargetLaughMemberName(String(result?.target_name || ''));
      setStatus(result?.enabled ? 'Targeted laugh enabled for this member in this group.' : 'Targeted laugh disabled for this group.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save targeted laugh settings.');
    } finally {
      setTargetLaughBusy(false);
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
    <Section
      id={'name-lock-' + threadId}
      title="Lock GC name"
      status={nameLockEnabled ? (nameLockMode === 'cycle' ? 'Cycling · ' + (cycleIntervalMs % 1000 ? (cycleIntervalMs / 1000) + 's' : (cycleIntervalMs / 1000) + 's') : 'Normal lock') : 'Off'}
      acc={nameLockAcc}
      hint="Applies only to this selected group. Other groups are unaffected."
    >
      <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, fontSize: 13 }}>
        <span>Enable name lock for this group</span>
        <button type="button" role="switch" aria-checked={nameLockEnabled}
          aria-label="Enable GC name lock for this group" className="gm-switch"
          disabled={off || nameLockBusy}
          onClick={() => setNameLockEnabled(value => !value)}><span /></button>
      </label>
      <label style={{ display: 'grid', gap: 6, fontSize: 12 }}>
        <span>Lock mode</span>
        <select value={nameLockMode} disabled={off || nameLockBusy}
          onChange={event => setNameLockMode(event.target.value as 'normal' | 'cycle')}>
          <option value="normal">Normal Lock — restore the saved name</option>
          <option value="cycle">Cycling Lock — rotate 10 names at a chosen interval</option>
        </select>
      </label>
      {nameLockMode === 'cycle' && <div style={{ display: 'grid', gap: 7 }}>
        <label style={{ display: 'grid', gap: 6, fontSize: 12 }}>
          <span>Cycling interval</span>
          <select value={[3000, 5000, 9000, 15000, 30000, 60000].includes(cycleIntervalMs) ? String(cycleIntervalMs) : 'custom'}
            disabled={off || nameLockBusy}
            onChange={event => {
              if (event.target.value !== 'custom') setCycleIntervalMs(Number(event.target.value));
            }}>
            <option value="3000">Every 3 seconds</option>
            <option value="5000">Every 5 seconds</option>
            <option value="9000">Every 9 seconds</option>
            <option value="15000">Every 15 seconds</option>
            <option value="30000">Every 30 seconds</option>
            <option value="60000">Every 60 seconds</option>
            <option value="custom">Custom interval</option>
          </select>
        </label>
        {![3000, 5000, 9000, 15000, 30000, 60000].includes(cycleIntervalMs) && <label style={{ display: 'grid', gap: 6, fontSize: 12 }}>
          <span>Custom interval (seconds)</span>
          <input type="number" min={1} max={300} step={1} value={cycleIntervalMs / 1000}
            disabled={off || nameLockBusy}
            onChange={event => setCycleIntervalMs(Math.round(Number(event.target.value) * 1000))}
            style={{ minWidth: 0, width: '100%', padding: '10px 11px', border: '1px solid var(--gm-line)', borderRadius: 10, background: 'rgba(255,255,255,.04)' }} />
          <span className="gm-note">Allowed range: 1–300 seconds.</span>
        </label>}
        <p className="gm-note">Enter exactly 10 names. This group rotates through them in order using the interval selected above.</p>
        {cycleNames.map((name, index) => <label key={index} style={{ display: 'grid', gridTemplateColumns: '28px minmax(0, 1fr)', alignItems: 'center', gap: 8, fontSize: 12 }}>
          <span>{index + 1}.</span>
          <input value={name} maxLength={80} disabled={off || nameLockBusy}
            onChange={event => setCycleNames(current => current.map((item, i) => i === index ? event.target.value : item))}
            placeholder={'Group name ' + (index + 1)} aria-label={'Cycling group name ' + (index + 1)}
            style={{ minWidth: 0, width: '100%', padding: '10px 11px', border: '1px solid var(--gm-line)', borderRadius: 10, background: 'rgba(255,255,255,.04)' }} />
        </label>)}
      </div>}
      <button type="button" className="gm-btn is-primary" disabled={off || nameLockBusy}
        onClick={() => void saveNameLock()}>{nameLockBusy ? 'Saving…' : 'Save name-lock settings'}</button>
    </Section>
    <Section
      id={'targeted-laugh-' + threadId}
      title="Targeted laugh reaction"
      status={targetLaughEnabled ? (targetLaughMemberName || 'Enabled') : 'Off'}
      acc={targetedLaughAcc}
      hint="Only reacts to the selected member’s messages in this group. Uses 😂 after a random 3–6 second delay."
    >
      <label style={{ display: 'grid', gap: 6, fontSize: 12 }}>
        <span>Choose a group member</span>
        <select value={targetLaughMemberId} disabled={off || targetLaughBusy}
          onChange={event => {
            const member = targetLaughMembers.find(item => item.user_id === event.target.value);
            setTargetLaughMemberId(event.target.value);
            setTargetLaughMemberName(member?.name || '');
          }}>
          <option value="">Select a member…</option>
          {targetLaughMemberId && !targetLaughMembers.some(member => member.user_id === targetLaughMemberId) &&
            <option value={targetLaughMemberId}>{targetLaughMemberName || ('Member ····' + targetLaughMemberId.slice(-4))}</option>}
          {targetLaughMembers.map(member =>
            <option key={member.user_id} value={member.user_id}>{member.name} ····{member.user_id.slice(-4)}</option>)}
        </select>
      </label>
      <Row label="Enable targeted laugh for this group">
        <button type="button" role="switch" aria-checked={targetLaughEnabled}
          aria-label="Enable targeted laugh reaction for this group" className="gm-switch"
          disabled={off || targetLaughBusy || (!targetLaughMemberId && !targetLaughEnabled)}
          onClick={() => setTargetLaughEnabled(value => !value)}><span /></button>
      </Row>
      <p className="gm-note">The bot will react only to this selected member. It will not react to other members or apply this setting to other GCs.</p>
      <button type="button" className="gm-btn is-primary" disabled={off || targetLaughBusy || (targetLaughEnabled && !targetLaughMemberId)}
        onClick={() => void saveTargetedLaugh()}>{targetLaughBusy ? 'Saving…' : 'Save targeted laugh settings'}</button>
    </Section>
    <TemporaryAdmins threadId={threadId} disabled={off} request={request} />
    {status && <p className="gm-note" role="status" aria-live="polite">{status}</p>}
  </Section>;
}
