import { useEffect, useState } from 'react';
import { ImagePlus, Save, Trash2 } from 'lucide-react';

type Settings = { enabled: boolean; message_template: string; media_data_url: string | null };
type Request = (path: string, method?: string, body?: unknown) => Promise<any>;

export default function AutoWelcomePanel({ selectedGroup, groups, onSelectGroup, request, recordAudit }: {
  selectedGroup: string;
  groups: Array<{ thread_id: string; name: string; participant_count?: number; archived?: boolean; left?: boolean }>;
  onSelectGroup: (threadId: string) => void;
  request: Request;
  recordAudit: (message: string) => void;
}) {
  const [enabled, setEnabled] = useState(false);
  const [message, setMessage] = useState('Welcome {{NAME}}!');
  const [media, setMedia] = useState<string | null>(null);
  const [status, setStatus] = useState('Choose a group to configure Auto Welcome.');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!selectedGroup) {
      setEnabled(false); setMessage('Welcome {{NAME}}!'); setMedia(null);
      setStatus('Choose a group to configure Auto Welcome.');
      return;
    }
    let cancelled = false;
    setStatus('Loading saved Auto Welcome settings…');
    void request('/api/dashboard/auto-welcome/' + encodeURIComponent(selectedGroup)).then(payload => {
      if (cancelled) return;
      const settings = payload.settings as Settings;
      setEnabled(settings.enabled === true);
      setMessage(typeof settings.message_template === 'string' ? settings.message_template : 'Welcome {{NAME}}!');
      setMedia(typeof settings.media_data_url === 'string' ? settings.media_data_url : null);
      setStatus('Loaded from PostgreSQL.');
    }).catch(error => { if (!cancelled) setStatus(error instanceof Error ? error.message : 'Could not load settings.'); });
    return () => { cancelled = true; };
  }, [selectedGroup, request]);

  const chooseImage = (file?: File) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type) || file.size > 2 * 1024 * 1024) {
      setStatus('Choose a PNG, JPG, GIF, or WEBP image up to 2 MiB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setMedia(reader.result);
    };
    reader.onerror = () => setStatus('Could not read that image.');
    reader.readAsDataURL(file);
  };

  const save = async () => {
    if (!selectedGroup) { setStatus('Choose a group first.'); return; }
    setBusy(true); setStatus('Saving settings and image…');
    try {
      const payload = await request('/api/dashboard/auto-welcome/' + encodeURIComponent(selectedGroup), 'PUT', {
        enabled, message_template: message, media_data_url: media || '',
      });
      const settings = payload.settings as Settings;
      setEnabled(settings.enabled === true);
      setMessage(settings.message_template);
      setMedia(settings.media_data_url || null);
      setStatus('Saved to PostgreSQL. The existing group-join listener will use these settings.');
      recordAudit('Auto Welcome settings saved for ' + selectedGroup);
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Could not save Auto Welcome settings.'); }
    finally { setBusy(false); }
  };

  return <section className="ops-panel">
    <header className="ops-panel-head"><div><p>GROUP AUTOMATION</p><h3>Auto Welcome</h3></div><ImagePlus size={18} /></header>
    <p className="ops-copy">Send a greeting when a member joins the selected group. Uses the existing join-event listener; no polling is added.</p>
    <label className="ops-label">Messenger group
      <select value={selectedGroup} onChange={event => onSelectGroup(event.target.value)}>
        <option value="">Select a group</option>
        {groups.filter(group => !group.archived && !group.left).map(group => <option key={group.thread_id} value={group.thread_id}>{group.name} · {group.participant_count ?? 0} members</option>)}
      </select>
    </label>
    <label className="ops-label ops-inline-control"><input className="ec-pill-toggle" type="checkbox" role="switch" checked={enabled} onChange={event => setEnabled(event.target.checked)} /> Enable Auto Welcome for this group</label>
    <label className="ops-label">Greeting template
      <textarea value={message} maxLength={1000} onChange={event => setMessage(event.target.value)} rows={3} placeholder="Welcome {{NAME}}!" />
    </label>
    <p className="ops-copy">Use <code>{'{{NAME}}'}</code> for the joining member’s name. If the join event has no name, the member ID is used.</p>
    <label className="ops-label">Optional image attachment
      <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={event => chooseImage(event.target.files?.[0])} />
    </label>
    {media && <div className="ops-welcome-preview"><img src={media} alt="Auto Welcome image preview" style={{ maxWidth: 180, maxHeight: 180, objectFit: 'contain' }} /><button type="button" className="ops-button" onClick={() => setMedia(null)}><Trash2 size={14} /> Remove image</button></div>}
    <p className="ops-copy">Images are sent as ordinary image attachments, not guaranteed native Messenger stickers.</p>
    <div className="ops-actions"><button type="button" className="ops-button is-primary" disabled={busy || !selectedGroup || !message.trim()} onClick={() => void save()}><Save size={15} /> {busy ? 'Saving…' : 'Save Auto Welcome'}</button></div>
    <p className="ops-copy" role="status">{status}</p>
  </section>;
}
