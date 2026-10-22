import { useCallback, useEffect, useState } from 'react';
import { Save, Sparkles } from 'lucide-react';

const API_URL = String(import.meta.env.VITE_ECLIPSE_API_URL || '').replace(/\/$/, '');
const KEY_STORAGE = 'eclipse_dashboard_key';

async function requestSettings(method: 'GET' | 'PUT', body?: unknown) {
  if (!API_URL) throw new Error('VITE_ECLIPSE_API_URL is not configured.');
  const key = sessionStorage.getItem(KEY_STORAGE) || '';
  const response = await fetch(`${API_URL}/api/dashboard/jaiden-target-countdown/settings`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-ECLIPSE-DASHBOARD-KEY': key },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || `Settings request failed (${response.status})`));
  return payload;
}

export default function JaidenCustomNicknameCard() {
  const [nickname, setNickname] = useState('');
  const [template, setTemplate] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await requestSettings('GET');
      setNickname(typeof payload.settings?.customNickname === 'string' ? payload.settings.customNickname : '');
      setTemplate(typeof payload.settings?.template === 'string' ? payload.settings.template : 'WIN: {{WIN}}\\nLOSE: {{LOSE}}\\nREASON: {{REASON}}\\nSTART: {{START}}\\nEND: {{END}}');
      setReason(typeof payload.settings?.reason === 'string' ? payload.settings.reason : 'DI TUMAGOS SA HEV CHALLENGE, NA-OUTPLAY SA COUNTDOWN 😭');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load Jaiden Target settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const payload = await requestSettings('PUT', { template, reason, customNickname: nickname.trim() });
      setNickname(typeof payload.settings?.customNickname === 'string' ? payload.settings.customNickname : nickname.trim());
      setMessage(nickname.trim() ? 'Custom fallback saved.' : 'Custom fallback cleared.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save custom nickname.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="deadpool-panel" aria-labelledby="jaiden-custom-nickname-title">
      <div className="deadpool-panel-head">
        <div><span>JAIDEN TARGET</span><h2 id="jaiden-custom-nickname-title">Custom nickname fallback</h2></div>
        <Sparkles size={18} />
      </div>
      <p>Used only when Auto Target cannot retrieve the selected target’s name. A successfully retrieved target name still takes priority.</p>
      <label htmlFor="jaiden-custom-nickname">Nickname to use instead of the default “kei”</label>
      <input
        id="jaiden-custom-nickname"
        type="text"
        maxLength={80}
        value={nickname}
        disabled={loading || saving}
        onChange={(event) => setNickname(event.target.value)}
        placeholder="e.g. saint moka paa"
      />
      <small>Leave blank to disable the fallback. Maximum 80 characters.</small>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <button className="deadpool-button" type="button" onClick={() => void save()} disabled={loading || saving}>
        <Save size={15} /> {saving ? 'SAVING…' : 'SAVE NICKNAME'}
      </button>
    </section>
  );
}
