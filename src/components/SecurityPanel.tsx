import { useCallback, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Clock3, Github, KeyRound, RefreshCw, Shield, ShieldAlert, ShieldCheck } from 'lucide-react';

type Installation = {
  installation_id: string;
  repository?: string;
  reported_fork?: string;
  version?: string;
  status: 'approved' | 'pending' | 'revoked';
  first_seen_at?: string;
  last_seen_at?: string;
  label?: string;
  app?: string;
  activation_code_pending?: boolean;
};

type RegistrationResult = {
  installation_id: string;
  activation_code: string;
  expires_at?: string;
  app?: string;
  label?: string;
};

type Fork = {
  full_name: string;
  html_url: string;
  created_at: string;
  updated_at: string;
  default_branch: string;
  private: boolean;
  owner?: string;
};

type SecuritySnapshot = {
  license?: {
    mode?: string;
    installation_id?: string;
    authorized?: boolean;
    status?: string;
    last_check_at?: string | null;
    last_error?: string | null;
  } | null;
  installations?: Installation[];
  forks?: Fork[];
  events?: Array<{ at: string; type: string; installation_id?: string }>;
  settings?: { max_approved_installations?: number };
  override?: { active?: boolean; expires_at?: string | null; expired_at?: string | null };
};

const URL_STORAGE = 'eclipse_test_bot_security_url';
const KEY_STORAGE = 'eclipse_test_bot_security_key';

function formatDate(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function StatusPill({ status }: { status: string }) {
  const style = status === 'approved'
    ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-200'
    : status === 'revoked'
      ? 'border-rose-400/20 bg-rose-400/10 text-rose-200'
      : 'border-amber-300/20 bg-amber-300/10 text-amber-100';
  return <span className={'rounded-full border px-2.5 py-1 text-[10px] uppercase tracking-[.12em] ' + style}>{status}</span>;
}

export default function SecurityPanel() {
  const [apiUrl, setApiUrl] = useState(() => sessionStorage.getItem(URL_STORAGE) || import.meta.env.VITE_TEST_BOT_SECURITY_API_URL || 'https://test-bot-2-0-mq5u.onrender.com');
  const [apiKey, setApiKey] = useState(() => sessionStorage.getItem(KEY_STORAGE) || '');
  const [snapshot, setSnapshot] = useState<SecuritySnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [maxInstallations, setMaxInstallations] = useState('0');
  const [overrideDuration, setOverrideDuration] = useState('60');
  const [registrationApp, setRegistrationApp] = useState<'mess-bot' | 'test-bot_2.0'>('mess-bot');
  const [registrationLabel, setRegistrationLabel] = useState('');
  const [registrationRepository, setRegistrationRepository] = useState('');
  const [registrationId, setRegistrationId] = useState('');
  const [registrationBusy, setRegistrationBusy] = useState(false);
  const [generatedRegistration, setGeneratedRegistration] = useState<RegistrationResult | null>(null);

  const request = useCallback(async (path: string, method = 'GET', body?: unknown) => {
    const base = apiUrl.trim().replace(/\/+$/, '');
    if (!base) throw new Error('Enter the original Test Bot service URL first.');
    if (!apiKey.trim()) throw new Error('Enter the Test Bot dashboard API key first.');
    const response = await fetch(base + path, {
      method,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-ECLIPSE-DASHBOARD-KEY': apiKey.trim(),
      },
      body: body === undefined ? (method === 'POST' ? '{}' : undefined) : JSON.stringify(body),
      cache: 'no-store',
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(String(payload.error || 'Security API returned HTTP ' + response.status));
    return payload;
  }, [apiUrl, apiKey]);

  const refresh = useCallback(async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      sessionStorage.setItem(URL_STORAGE, apiUrl.trim());
      sessionStorage.setItem(KEY_STORAGE, apiKey.trim());
      const [status, installations, events, settings, overrideResult] = await Promise.all([
        request('/api/dashboard/security/status'),
        request('/api/dashboard/security/installations'),
        request('/api/dashboard/security/events'),
        request('/api/dashboard/security/license-settings'),
        request('/api/dashboard/security/license-override'),
      ]);
      let forks: Fork[] = [];
      try {
        const forkResult = await request('/api/dashboard/security/forks');
        forks = forkResult.forks || [];
      } catch (forkError) {
        setError('Installation controls are available, but GitHub fork discovery failed: ' + (forkError instanceof Error ? forkError.message : 'unknown error'));
      }
      setSnapshot({
        license: status.license,
        installations: installations.installations || [],
        forks,
        events: events.events || [],
        settings: settings.settings || { max_approved_installations: 0 },
        override: overrideResult.override,
      });
      setMaxInstallations(String(settings.settings?.max_approved_installations ?? 0));
      setNotice('Connected to the original Test Bot license authority.');
    } catch (value) {
      setSnapshot(null);
      setError(value instanceof Error ? value.message : 'Could not load ECLIPSE security data.');
    } finally {
      setBusy(false);
    }
  }, [apiUrl, apiKey, request]);

  const setInstallationStatus = async (id: string, action: 'approve' | 'revoke') => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request('/api/dashboard/security/installations/' + encodeURIComponent(id) + '/' + action, 'POST');
      setNotice('Installation ' + (action === 'approve' ? 'approved' : 'revoked') + '.');
      await refresh();
    } catch (value) {
      setError(value instanceof Error ? value.message : 'Could not update installation.');
      setBusy(false);
    }
  };

  const createRegistration = async () => {
    setRegistrationBusy(true);
    setError('');
    setNotice('');
    setGeneratedRegistration(null);
    try {
      const result = await request('/api/dashboard/security/installations', 'POST', {
        app: registrationApp,
        label: registrationLabel.trim(),
        repository: registrationRepository.trim(),
        installation_id: registrationId.trim(),
      });
      const installation = result.installation || result;
      if (!installation.installation_id || !result.activation_code) {
        throw new Error('The authority did not return an installation ID and activation code.');
      }
      setGeneratedRegistration({
        installation_id: String(installation.installation_id),
        activation_code: String(result.activation_code),
        expires_at: installation.activation_code_expires_at ? String(installation.activation_code_expires_at) : undefined,
        app: registrationApp,
        label: registrationLabel.trim(),
      });
      setRegistrationId(String(installation.installation_id));
      await refresh();
      setNotice('Registration created. Copy the activation code now; it is shown only once.');
    } catch (value) {
      setError(value instanceof Error ? value.message : 'Could not create installation registration.');
    } finally {
      setRegistrationBusy(false);
    }
  };

  const copyRegistrationValue = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(label + ' copied to clipboard.');
    } catch {
      setError('Clipboard access is unavailable. Select and copy the value manually.');
    }
  };

  const saveLicenseSettings = async () => {
    const value = Number(maxInstallations);
    if (!Number.isInteger(value) || value < 0 || value > 10000) {
      setError('Enter a whole-number installation limit from 0 to 10000. Use 0 for unlimited.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request('/api/dashboard/security/license-settings', 'POST', {
        max_approved_installations: value,
      });
      setSnapshot(current => current ? { ...current, settings: result.settings } : current);
      setNotice(value === 0 ? 'Installation limit disabled (unlimited).' : 'Installation limit saved.');
    } catch (value) {
      setError(value instanceof Error ? value.message : 'Could not save installation limit.');
    } finally {
      setBusy(false);
    }
  };

  const setLicenseOverride = async (enabled: boolean) => {
    if (enabled && !window.confirm('Temporarily bypass Test Bot 2.0 license approval for all new client installations? This allows deployments without owner approval until the timer expires.')) return;
    if (!enabled && !window.confirm('Turn the temporary bypass OFF now and restore license enforcement for new verification requests?')) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request('/api/dashboard/security/license-override', 'POST', {
        enabled,
        duration_minutes: Number(overrideDuration),
      });
      setSnapshot(current => current ? { ...current, override: result.override } : current);
      setNotice(enabled ? 'Temporary license bypass enabled. It will automatically expire.' : 'License enforcement restored immediately.');
      await refresh();
    } catch (value) {
      setError(value instanceof Error ? value.message : 'Could not change temporary license override.');
    } finally {
      setBusy(false);
    }
  };

  const installations = snapshot?.installations || [];
  const approved = installations.filter(item => item.status === 'approved').length;
  const pending = installations.filter(item => item.status === 'pending').length;
  const revoked = installations.filter(item => item.status === 'revoked').length;
  const metricCards: Array<[string, string, typeof Shield]> = [
    ['AUTHORIZED', String(approved), ShieldCheck],
    ['PENDING', String(pending), Clock3],
    ['REVOKED', String(revoked), ShieldAlert],
    ['PUBLIC FORKS', String(snapshot?.forks?.length ?? '—'), Github],
  ];

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[9px] uppercase tracking-[.24em] text-cyan-200/50">ECLIPSE / ownership layer</p>
          <h2 className="mt-1 text-2xl font-semibold text-white/90">License & Anti-Fork Security</h2>
          <p className="mt-1 max-w-2xl text-xs leading-6 text-white/45">Manage Main Mess Bot and Test Bot 2.0 registrations, activation codes, approvals, revocations, and public fork discovery from the main ECLIPSE dashboard. The original Test Bot service remains the Neon-backed license authority.</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-rose-300/15 bg-rose-300/5 px-3 py-2 text-[10px] uppercase tracking-[.13em] text-rose-100/70"><Shield size={14}/> Main dashboard control</span>
      </div>

      <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-white/75"><KeyRound size={15}/> License authority connection</div>
        <div className="grid gap-3 md:grid-cols-[1.3fr_1fr_auto]">
          <label className="block text-[10px] uppercase tracking-[.12em] text-white/35">License authority service URL
            <input value={apiUrl} onChange={event => setApiUrl(event.target.value)} placeholder="https://your-test-bot.onrender.com" className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs normal-case tracking-normal text-white/80 outline-none focus:border-cyan-300/40"/>
          </label>
          <label className="block text-[10px] uppercase tracking-[.12em] text-white/35">License authority owner key
            <input type="password" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder="Paste the private owner key" className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs normal-case tracking-normal text-white/80 outline-none focus:border-cyan-300/40"/>
          </label>
          <button type="button" disabled={busy} onClick={() => void refresh()} className="self-end rounded-xl border border-cyan-300/25 bg-cyan-300/10 px-4 py-2.5 text-xs font-semibold text-cyan-100 disabled:opacity-40"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className={busy ? 'animate-spin' : ''}/> Connect</span></button>
        </div>
        <p className="mt-3 text-[10px] leading-5 text-white/35">The URL and owner key are stored in this browser tab's session storage. Do not put the Ed25519 signing private key here; use only the authority's owner dashboard key.</p>
      </div>

      {error && <div className="flex items-start gap-2 rounded-xl border border-rose-300/20 bg-rose-300/5 p-3 text-xs text-rose-100/80"><AlertTriangle size={15} className="mt-0.5 shrink-0"/>{error}</div>}
      {notice && <div className="flex items-center gap-2 rounded-xl border border-emerald-300/15 bg-emerald-300/5 p-3 text-xs text-emerald-100/75"><CheckCircle2 size={15}/>{notice}</div>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {metricCards.map(([label, value, Glyph]) => <div key={label} className="rounded-2xl border border-white/8 bg-white/[.025] p-4"><div className="flex items-center justify-between text-white/35"><span className="text-[9px] uppercase tracking-[.16em]">{label}</span><Glyph size={15}/></div><p className="mt-3 text-2xl font-semibold text-white/85">{value}</p></div>)}
      </div>

      <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
        <div className="mb-3"><p className="text-[9px] uppercase tracking-[.18em] text-white/30">license policy</p><h3 className="mt-1 text-sm font-semibold text-white/80">Approved installation limit</h3></div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block min-w-0 flex-1 text-[10px] uppercase tracking-[.12em] text-white/35">Maximum approved installations
            <input type="number" min="0" max="10000" step="1" value={maxInstallations} onChange={event => setMaxInstallations(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs normal-case tracking-normal text-white/80 outline-none focus:border-cyan-300/40"/>
          </label>
          <button type="button" disabled={busy} onClick={() => void saveLicenseSettings()} className="rounded-xl border border-cyan-300/25 bg-cyan-300/10 px-4 py-2.5 text-xs font-semibold text-cyan-100 disabled:opacity-40">Save limit</button>
        </div>
        <p className="mt-2 text-[10px] leading-5 text-white/35">Set 0 for unlimited. The owner installation is excluded. New approvals are blocked when the limit is reached; existing approvals are not automatically revoked if you lower the limit.</p>
      </div>

      <div className="rounded-2xl border border-amber-300/20 bg-amber-300/[.04] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-[9px] uppercase tracking-[.18em] text-amber-200/50">owner emergency control</p><h3 className="mt-1 text-sm font-semibold text-white/85">Temporary License Override</h3>
            <p className="mt-1 max-w-xl text-[10px] leading-5 text-white/40">Temporarily bypasses owner approval for new Test Bot client installations only. It does not permanently approve installations. The override expires automatically.</p>
          </div>
          <span className={'rounded-full border px-3 py-1.5 text-[10px] uppercase tracking-wider ' + (snapshot?.override?.active ? 'border-amber-300/30 bg-amber-300/10 text-amber-100' : 'border-emerald-300/20 bg-emerald-300/5 text-emerald-100/70')}>{snapshot?.override?.active ? 'BYPASS ACTIVE' : 'ENFORCEMENT ON'}</span>
        </div>
        {snapshot?.override?.active && <p className="mt-2 text-xs text-amber-100/80">Expires: {formatDate(snapshot.override.expires_at)}</p>}
        <div className="mt-3 flex flex-wrap items-end gap-3">
          {!snapshot?.override?.active && <label className="text-[10px] uppercase tracking-[.12em] text-white/35">Duration
            <select value={overrideDuration} onChange={event => setOverrideDuration(event.target.value)} className="mt-2 block rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs text-white/80">
              <option value="30">30 minutes</option><option value="60">1 hour</option><option value="1440">24 hours</option>
            </select>
          </label>}
          <button type="button" disabled={busy || !snapshot} onClick={() => void setLicenseOverride(!snapshot?.override?.active)} className={'rounded-xl border px-4 py-2.5 text-xs font-semibold disabled:opacity-40 ' + (snapshot?.override?.active ? 'border-emerald-300/25 bg-emerald-300/10 text-emerald-100' : 'border-amber-300/25 bg-amber-300/10 text-amber-100')}>{snapshot?.override?.active ? 'Turn Override OFF' : 'Turn Override ON'}</button>
        </div>
      </div>
      <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[9px] uppercase tracking-[.18em] text-white/30">owner provisioning</p>
            <h3 className="mt-1 text-sm font-semibold text-white/85">Register an installation</h3>
            <p className="mt-1 max-w-2xl text-[10px] leading-5 text-white/40">Pre-register a Main Mess Bot or Test Bot deployment and issue a one-time activation code. Enter an existing pending ID to reissue an expired or lost code.</p>
          </div>
          <span className="rounded-full border border-rose-300/20 bg-rose-300/5 px-3 py-1.5 text-[9px] uppercase tracking-[.12em] text-rose-100/70">Neon-backed authority</span>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-[10px] uppercase tracking-[.12em] text-white/35">Application
            <select value={registrationApp} onChange={event => setRegistrationApp(event.target.value as 'mess-bot' | 'test-bot_2.0')} className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs normal-case tracking-normal text-white/80 outline-none focus:border-rose-300/40">
              <option value="mess-bot">Main Mess Bot</option>
              <option value="test-bot_2.0">Test Bot 2.0</option>
            </select>
          </label>
          <label className="block text-[10px] uppercase tracking-[.12em] text-white/35">Owner label
            <input value={registrationLabel} onChange={event => setRegistrationLabel(event.target.value)} maxLength={100} placeholder="e.g. Friend's production fork" className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs normal-case tracking-normal text-white/80 outline-none focus:border-rose-300/40"/>
          </label>
          <label className="block text-[10px] uppercase tracking-[.12em] text-white/35">Repository (optional)
            <input value={registrationRepository} onChange={event => setRegistrationRepository(event.target.value)} maxLength={200} placeholder="owner/repository" className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs normal-case tracking-normal text-white/80 outline-none focus:border-rose-300/40"/>
          </label>
          <label className="block text-[10px] uppercase tracking-[.12em] text-white/35">Existing installation ID (optional)
            <input value={registrationId} onChange={event => setRegistrationId(event.target.value)} maxLength={64} placeholder="Leave blank to generate a new ID" className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 font-mono text-[10px] normal-case tracking-normal text-white/80 outline-none focus:border-rose-300/40"/>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-[9px] leading-5 text-white/30">Codes expire after seven days and are consumed on first successful verification. Never share the code publicly or commit it to source control.</p>
          <button type="button" disabled={busy || registrationBusy || !snapshot} onClick={() => void createRegistration()} className="rounded-xl border border-rose-300/25 bg-rose-300/10 px-4 py-2.5 text-xs font-semibold text-rose-100 disabled:opacity-40">{registrationBusy ? 'CREATING…' : 'CREATE REGISTRATION'}</button>
        </div>
        {generatedRegistration && (
          <div className="mt-4 rounded-xl border border-emerald-300/20 bg-emerald-300/[.045] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-emerald-100/80">One-time activation details</p>
              <span className="text-[9px] text-emerald-100/55">{generatedRegistration.expires_at ? 'Expires ' + formatDate(generatedRegistration.expires_at) : 'Valid for seven days'}</span>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div className="min-w-0">
                <p className="text-[9px] uppercase tracking-[.12em] text-white/35">Installation ID</p>
                <code className="mt-1 block break-all text-[10px] text-white/80">{generatedRegistration.installation_id}</code>
                <button type="button" onClick={() => void copyRegistrationValue(generatedRegistration.installation_id, 'Installation ID')} className="mt-2 rounded-lg border border-white/10 px-2.5 py-1.5 text-[9px] text-white/65">COPY ID</button>
              </div>
              <div className="min-w-0">
                <p className="text-[9px] uppercase tracking-[.12em] text-white/35">Activation code · shown once</p>
                <code className="mt-1 block break-all text-[10px] text-emerald-100">{generatedRegistration.activation_code}</code>
                <button type="button" onClick={() => void copyRegistrationValue(generatedRegistration.activation_code, 'Activation code')} className="mt-2 rounded-lg border border-emerald-300/20 px-2.5 py-1.5 text-[9px] text-emerald-100/80">COPY CODE</button>
              </div>
            </div>
            <div className="mt-3 rounded-lg border border-white/8 bg-black/25 p-2.5">
              <p className="text-[9px] uppercase tracking-[.12em] text-white/35">Target Render service environment</p>
              <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all text-[10px] leading-5 text-white/70">{'ECLIPSE_INSTALLATION_ID=' + generatedRegistration.installation_id + '\nECLIPSE_ACTIVATION_CODE=' + generatedRegistration.activation_code}</pre>
              <button type="button" onClick={() => void copyRegistrationValue('ECLIPSE_INSTALLATION_ID=' + generatedRegistration.installation_id + '\nECLIPSE_ACTIVATION_CODE=' + generatedRegistration.activation_code, 'Environment variables')} className="mt-2 rounded-lg border border-white/10 px-2.5 py-1.5 text-[9px] text-white/65">COPY ENV VARS</button>
            </div>
          </div>
        )}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_.8fr]">
        <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
          <div className="mb-3 flex items-center justify-between gap-2"><div><p className="text-[9px] uppercase tracking-[.18em] text-white/30">deployment registry</p><h3 className="mt-1 text-sm font-semibold text-white/80">Installations</h3></div><span className="text-[10px] text-white/30">{installations.length} recorded</span></div>
          <div className="space-y-2">
            {installations.length ? installations.map(item => <div key={item.installation_id} className="rounded-xl border border-white/8 bg-white/[.025] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><p className="break-all font-mono text-[10px] text-white/70">{item.installation_id}</p><p className="mt-1 text-[10px] text-white/35">{item.label ? item.label + ' · ' : ''}{item.app || 'application'} · {item.repository || 'Repository not reported'} {item.reported_fork ? '· ' + item.reported_fork : ''}</p>{item.activation_code_pending && <p className="mt-1 text-[9px] text-amber-200/70">Activation code issued · expires after seven days</p>}</div><StatusPill status={item.status}/></div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><span className="text-[9px] text-white/30">Last seen {formatDate(item.last_seen_at)}</span><div className="flex gap-2">{item.status !== 'approved' && <button disabled={busy} onClick={() => void setInstallationStatus(item.installation_id, 'approve')} className="rounded-lg border border-emerald-300/20 px-2.5 py-1.5 text-[9px] text-emerald-100/80 disabled:opacity-40">Approve</button>}{item.status !== 'revoked' && item.installation_id !== snapshot?.license?.installation_id && <button disabled={busy} onClick={() => void setInstallationStatus(item.installation_id, 'revoke')} className="rounded-lg border border-rose-300/20 px-2.5 py-1.5 text-[9px] text-rose-100/80 disabled:opacity-40">Revoke</button>}</div></div>
            </div>) : <p className="rounded-xl border border-dashed border-white/10 p-5 text-center text-xs text-white/30">Connect to load registered installations.</p>}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
            <div className="mb-3 flex items-center gap-2"><Github size={15} className="text-white/50"/><h3 className="text-sm font-semibold text-white/80">GitHub fork discovery</h3></div>
            <div className="max-h-72 space-y-2 overflow-auto">
              {(snapshot?.forks || []).length ? snapshot!.forks!.map(fork => <a key={fork.full_name} href={fork.html_url} target="_blank" rel="noreferrer" className="block rounded-xl border border-white/8 bg-white/[.025] p-3 hover:border-cyan-300/20"><div className="flex items-center justify-between gap-2"><span className="truncate text-xs text-white/75">{fork.full_name}</span><span className="text-[9px] text-white/30">{fork.private ? 'Private' : 'Public'}</span></div><p className="mt-1 text-[9px] text-white/35">Created {formatDate(fork.created_at)}</p></a>) : <p className="text-xs text-white/30">No fork data loaded. Connect to refresh GitHub.</p>}
            </div>
            <p className="mt-3 text-[9px] leading-5 text-white/30">GitHub fork discovery is not proof that a fork is running a deployment. Installation IDs are the enforcement identity.</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
            <div className="mb-3 flex items-center gap-2"><Activity size={15} className="text-white/50"/><h3 className="text-sm font-semibold text-white/80">Security events</h3></div>
            <div className="max-h-48 space-y-2 overflow-auto">
              {(snapshot?.events || []).slice(0, 30).map((event, index) => <div key={event.at + ':' + index} className="border-b border-white/5 pb-2 last:border-0"><p className="text-[10px] text-white/65">{event.type}</p><p className="mt-1 text-[9px] text-white/30">{formatDate(event.at)} {event.installation_id ? '· ' + event.installation_id : ''}</p></div>)}
              {!snapshot?.events?.length && <p className="text-xs text-white/30">No security events loaded.</p>}
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-amber-300/15 bg-amber-300/[.035] p-4">
        <div className="flex items-start gap-2"><AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-200/70"/><div><p className="text-xs font-semibold text-amber-100/80">Existing fork compatibility</p><p className="mt-1 text-[10px] leading-5 text-white/45">Existing forks still running the old code are unaffected. If an existing fork updates to this protected version, its installation must be approved. Public GitHub forks are listed separately and are not automatically disabled.</p></div></div>
      </div>
    </section>
  );
}
