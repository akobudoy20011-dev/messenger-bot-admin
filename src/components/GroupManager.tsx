import { useEffect, useMemo, useState } from 'react';
import { Section, Row, useOneOpen } from './Compact';
import type { CSSProperties, ReactNode } from 'react';
import { Archive, Check, Clock3, LogOut, MessageCircle, RotateCcw, Search, Trash2, X } from 'lucide-react';
import './GroupManager.css';

export type Group = {
  thread_id: string;
  name: string;
  participant_count: number;
  last_seen_at: string | null;
  bot_enabled?: boolean;
  roast_enabled?: boolean;
  slash_pool_enabled?: boolean;
  fun_enabled?: boolean;
  target_user_id?: string | null;
  target_name?: string | null;
  bang_enabled?: boolean;
  jaiden_interval_seconds?: number;
  jaiden_cooldown_mode?: 'extend' | 'queue' | 'ignore';
  jaiden_reply_mode?: 'always' | 'random';
  jaiden_typing_enabled?: boolean;
  target_set_at?: string | null;
  archived?: boolean;
  left?: boolean;
  metadata_unavailable?: boolean;
  has_custom_settings?: boolean;
};
export type GroupMember = { user_id: string; name: string };
type SettingKey = 'bot_enabled' | 'roast_enabled' | 'slash_pool_enabled' | 'fun_enabled';
type PendingGroupAction = { kind: 'archive' | 'restore' | 'leave'; group: Group };

type Props = {
  groups: Group[];
  selectedGroup: string;
  onSelect: (threadId: string) => void;
  busy: boolean;
  locked: boolean;
  onToggle: (group: Group, key: SettingKey, label: string) => void;
  members: GroupMember[];
  selectedTargetId: string;
  onPickTarget: (userId: string) => void;
  bangEnabled: boolean;
  jaidenIntervalSeconds: number;
  onJaidenIntervalChange: (seconds: number) => void;
  jaidenCooldownMode: 'extend' | 'queue' | 'ignore';
  onJaidenCooldownModeChange: (mode: 'extend' | 'queue' | 'ignore') => void;
  jaidenReplyMode: 'always' | 'random';
  onJaidenReplyModeChange: (mode: 'always' | 'random') => void;
  jaidenTypingEnabled: boolean;
  onJaidenTypingChange: (enabled: boolean) => void;
  onSaveTarget: (bang?: boolean) => void;
  onClearTarget: () => void;
  targetStatus: string;
  groupStatus: string;
  onRefresh: () => void;
  onForceClean: () => void;
  cleaningCache: boolean;
  cacheStatus: string;
  onArchive: (group: Group, archived: boolean) => void;
  onLeave: (group: Group) => void;
  onOpenChat?: (group: Group) => void;
  renderProfile?: (group: Group, acc: ReturnType<typeof useOneOpen>) => ReactNode;
};

function timeAgo(iso: string | null) {
  if (!iso) return 'in inbox';
  const date = new Date(iso).getTime();
  if (!Number.isFinite(date)) return 'last seen unknown';
  const mins = Math.max(0, Math.round((Date.now() - date) / 60000));
  if (mins < 1) return 'active now';
  if (mins < 60) return mins + 'm ago';
  if (mins < 1440) return Math.round(mins / 60) + 'h ago';
  return Math.round(mins / 1440) + 'd ago';
}

function Switch({ on, onClick, disabled, label }: {
  on: boolean; onClick: () => void; disabled: boolean; label: string;
}) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label}
    className="gm-switch" onClick={onClick} disabled={disabled}><span /></button>;
}

function Chip({ on, onClick, disabled, children, title }: {
  on: boolean; onClick: () => void; disabled: boolean; children: ReactNode; title?: string;
}) {
  return <button type="button" className={'gm-chip' + (on ? ' is-on' : '')}
    aria-pressed={on} onClick={onClick} disabled={disabled} title={title}>{children}</button>;
}

export default function GroupManager(p: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'inbox' | 'archived'>('all');
  const [memberQuery, setMemberQuery] = useState('');
  const [targetPickerOpen, setTargetPickerOpen] = useState(false);
  const [targetNotice, setTargetNotice] = useState('');
  const [pendingAction, setPendingAction] = useState<PendingGroupAction | null>(null);
  const acc = useOneOpen();

  useEffect(() => {
    if (!p.targetStatus || /choose a group|no permanent target is set/i.test(p.targetStatus)) {
      setTargetNotice('');
      return;
    }
    setTargetNotice(p.targetStatus);
    const timer = window.setTimeout(() => setTargetNotice(''), 4000);
    return () => window.clearTimeout(timer);
  }, [p.targetStatus]);
  const off = p.busy || p.locked;
  const memberDisplayName = (member: GroupMember | undefined) => {
    const name = String(member?.name || '').trim();
    const id = String(member?.user_id || '').trim();
    const isPlaceholder = /^(?:facebook(?:\s+user)?|messenger(?:\s+user)?|unknown|unnamed|user)(?:\s+\d+)?(?:\s*[·•-]+\s*\d{4,32})?(?:\s*[·•-]\s*\d{6,32})?$/i.test(name);
    return !name || /^\d{6,32}$/.test(name) || name === id || isPlaceholder
      ? 'Name unavailable ····' + id.slice(-4)
      : name;
  };

  const visible = useMemo(() => p.groups.filter(g => {
    // Offline placeholders are shown only when a real user override is saved.
    // This keeps stale default thread IDs out of every Groups filter.
    if (g.metadata_unavailable && !g.archived && g.has_custom_settings !== true) return false;
    // Empty thread records are often partial/stale Messenger metadata, not usable groups.
    if (g.participant_count <= 0 && !g.archived && !g.metadata_unavailable) return false;
    if (filter === 'archived') {
      if (!g.archived) return false;
    } else {
      if (g.archived) return false;
      if (filter === 'active' && !g.last_seen_at) return false;
      if (filter === 'inbox' && g.last_seen_at) return false;
    }
    return g.name.toLowerCase().includes(query.trim().toLowerCase());
  }), [p.groups, query, filter]);

  const filteredMembers = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    return q ? p.members.filter(m => m.name.toLowerCase().includes(q)) : p.members;
  }, [p.members, memberQuery]);

  return <div className="gm">
    <div className="gm-tools">
      <label className="gm-search"><Search size={15} />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search groups" aria-label="Search groups" />
      </label>
      <div className="gm-filters" role="tablist" aria-label="Filter groups">
        {(['all', 'active', 'inbox', 'archived'] as const).map(f =>
          <button key={f} type="button" role="tab" aria-selected={filter === f}
            className={filter === f ? 'is-on' : ''} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : f === 'active' ? 'Active' : f === 'inbox' ? 'In inbox' : 'Archived'}
          </button>)}
      </div>
    </div>

    {visible.length === 0 && <p className="gm-empty">{p.groups.length ? 'No groups match.' : p.groupStatus}</p>}

    <div className="gm-list">
      {visible.map(group => {
        const open = p.selectedGroup === group.thread_id;
        const botOn = group.bot_enabled !== false;
        const hasTarget = !!group.target_user_id;
        const targetMember = p.members.find(member => member.user_id === group.target_user_id);
        const savedTargetName = String(group.target_name || '').trim();
        const targetDisplayName = memberDisplayName(targetMember) !== 'Name unavailable'
          ? memberDisplayName(targetMember)
          : (savedTargetName &&
              !/^\d{6,32}$/.test(savedTargetName) &&
              savedTargetName !== String(group.target_user_id || '') &&
              !/^Messenger user \d+$/i.test(savedTargetName)
                ? savedTargetName
                : 'Name unavailable');
        return <article key={group.thread_id} className={'gm-card' + (open ? ' is-open' : '') + (botOn ? '' : ' is-off')}>
          <div className="gm-head">
            <button type="button" className="gm-name" onClick={() => p.onSelect(group.thread_id)} aria-expanded={open}>
              <strong>{group.name}</strong>
              <small>{group.metadata_unavailable ? 'Saved settings · Messenger details unavailable' : group.participant_count + ' members · ' + timeAgo(group.last_seen_at)}</small>
            </button>
            <Switch on={botOn} disabled={off} label={'Bot in ' + group.name}
              onClick={() => p.onToggle(group, 'bot_enabled', 'main bot')} />
          </div>

          <div className="gm-body"><div className="gm-body-inner">
            {!group.archived && <div className="gm-chips">
              <Chip on={group.roast_enabled !== false} disabled={off}
                onClick={() => p.onToggle(group, 'roast_enabled', '/ Banat')}>/ Banat</Chip>
              <Chip on={group.slash_pool_enabled === true} disabled={off}
                onClick={() => p.onToggle(group, 'slash_pool_enabled', '\\ Banat')}>{'\\'} Banat</Chip>
              <Chip on={group.fun_enabled !== false} disabled={off}
                onClick={() => p.onToggle(group, 'fun_enabled', 'games')}>Games</Chip>
            </div>}
            {group.archived && <p className="gm-note">Archived — ECLIPSE ignores this group until you restore it.</p>}

            <Section
              id={'target-' + group.thread_id}
              title="Banat target"
              status={hasTarget ? targetDisplayName : 'None'}
              on={hasTarget}
              acc={acc}
            >
              <button type="button" className="gm-target-picker-trigger" onClick={() => setTargetPickerOpen(true)}>
                <span><Search size={15} />{p.selectedTargetId ? memberDisplayName(p.members.find(m => m.user_id === p.selectedTargetId)) : 'Choose a member'}</span>
                <span className="gm-target-picker-meta">{p.members.length} members <span aria-hidden="true">›</span></span>
              </button>
              <div className="gm-actions">
                <button type="button" className="gm-btn is-primary gm-action-pill" onClick={() => p.onSaveTarget()}
                  disabled={off || !p.selectedTargetId}>Set target</button>
                <button type="button" className="gm-text-link gm-action-pill" onClick={p.onClearTarget}
                  disabled={off || !hasTarget}>Clear</button>
              </div>
              <Row label="! Jaiden mode">
                <Switch on={p.bangEnabled} disabled={off || !p.selectedTargetId}
                  label="! Jaiden mode" onClick={() => p.onSaveTarget(!p.bangEnabled)} />
              </Row>
              <p className="gm-note">When enabled, messages starting with <code>!</code> use the selected Jaiden target. Normal commands such as <code>!help</code> and <code>!trivia</code> keep their usual behavior.</p>
              <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
                <label style={{ display: 'grid', gap: 6, fontSize: 12 }}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span>! Jaiden minimum reply interval</span><strong>{p.jaidenIntervalSeconds}s</strong>
                  </span>
                  <input type="range" min={3} max={120} step={1} value={p.jaidenIntervalSeconds}
                    onChange={e => p.onJaidenIntervalChange(Number(e.target.value))}
                    disabled={off || !p.selectedTargetId} aria-label="Jaiden minimum reply interval"
                    style={{ "--gm-range-progress": `${((p.jaidenIntervalSeconds - 3) / 117) * 100}%` } as CSSProperties} />
                  <span style={{ opacity: 0.7 }}>3–120 seconds. When ! Jaiden mode is ON, replies use this cooldown behavior.</span>
                </label>
                <label style={{ display: 'grid', gap: 5, fontSize: 12 }}>
                  <span>Cooldown behavior</span>
                  <select value={p.jaidenCooldownMode} onChange={e => p.onJaidenCooldownModeChange(e.target.value as 'extend' | 'queue' | 'ignore')}
                    disabled={off || !p.selectedTargetId}>
                    <option value="extend">Extend — restart timer on each message</option>
                    <option value="queue">Queue — reply to each message in order</option>
                    <option value="ignore">Ignore — keep the first pending reply</option>
                  </select>
                </label>
                <label style={{ display: 'grid', gap: 5, fontSize: 12 }}>
                  <span>! Jaiden reply mode</span>
                  <select value={p.jaidenReplyMode} onChange={e => p.onJaidenReplyModeChange(e.target.value as 'always' | 'random')}
                    disabled={off || !p.selectedTargetId}>
                    <option value="always">Always reply</option>
                    <option value="random">Random — 50% reply chance</option>
                  </select>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 12 }}>
                  <span>Typing indicator</span>
                  <Switch on={p.jaidenTypingEnabled} disabled={off || !p.selectedTargetId}
                    label="! Jaiden typing indicator" onClick={() => p.onJaidenTypingChange(!p.jaidenTypingEnabled)} />
                </label>
                <button type="button" className="gm-btn is-primary" onClick={() => p.onSaveTarget()}
                  disabled={off || !p.selectedTargetId}>Save ! Jaiden settings</button>
              </div>
              {targetNotice && <p className="gm-note" role="status" aria-live="polite">{targetNotice}</p>}
            </Section>
            {open && p.renderProfile?.(group, acc)}
            <div className="gm-meta-actions">
              {!group.left && p.onOpenChat && <button type="button" className="gm-link" disabled={off}
                onClick={() => p.onOpenChat?.(group)}>
                <MessageCircle size={14} /> Chat
              </button>}
              {!group.left
                ? <button type="button" className="gm-link" disabled={off}
                    onClick={() => setPendingAction({ kind: group.archived ? 'restore' : 'archive', group })}>
                    {group.archived ? <RotateCcw size={14} /> : <Archive size={14} />}
                    {group.archived ? 'Restore group' : 'Archive'}
                  </button>
                : <span className="gm-note">Left Messenger group</span>}
              {!group.left && <button type="button" className="gm-link is-danger" disabled={off}
                onClick={() => setPendingAction({ kind: 'leave', group })}>
                <LogOut size={14} /> Leave group
              </button>}
            </div>
          </div></div>
        </article>;
      })}
    </div>

      {pendingAction && <div className="gm-sheet-backdrop gm-action-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setPendingAction(null); }}>
        <section className="gm-sheet gm-action-sheet" role="dialog" aria-modal="true" aria-labelledby="gm-action-title" aria-describedby="gm-action-description">
          <div className="gm-sheet-head">
            <div><span className="gm-sheet-eyebrow">REVIEW GROUP ACTION</span><h3 id="gm-action-title">{pendingAction.kind === 'leave' ? 'Leave this group?' : pendingAction.kind === 'archive' ? 'Archive this group?' : 'Restore this group?'}</h3></div>
            <button type="button" className="gm-sheet-close" aria-label="Cancel group action" onClick={() => setPendingAction(null)}><X size={18} /></button>
          </div>
          <div className="gm-note gm-action-target">
            <strong>{pendingAction.group.name}</strong>
            <span>Thread ID: {pendingAction.group.thread_id}</span>
          </div>
          <div id="gm-action-description" className="gm-note gm-action-description">
            {pendingAction.kind === 'leave'
              ? 'ECLIPSE will leave this Messenger group and archive it. No request has been sent yet.'
              : pendingAction.kind === 'archive'
                ? 'This group will be archived and ignored by ECLIPSE. Saved settings remain available for restoration. No request has been sent yet.'
                : 'This group will return to the active group list. No request has been sent yet.'}
          </div>
          <div className="gm-actions gm-action-buttons">
            <button type="button" className="gm-btn gm-action-pill" onClick={() => setPendingAction(null)}>Cancel</button>
            <button type="button" className={`gm-btn gm-action-pill ${pendingAction.kind === 'leave' ? 'is-danger-action' : 'is-primary'}`} disabled={p.busy} onClick={() => {
              const action = pendingAction;
              setPendingAction(null);
              if (action.kind === 'leave') p.onLeave(action.group);
              else p.onArchive(action.group, action.kind === 'archive');
            }}>
              {p.busy ? <Clock3 size={14} className="animate-spin" /> : pendingAction.kind === 'leave' ? <LogOut size={14} /> : pendingAction.kind === 'archive' ? <Archive size={14} /> : <RotateCcw size={14} />}
              {p.busy ? 'Working…' : pendingAction.kind === 'leave' ? 'Confirm leave' : pendingAction.kind === 'archive' ? 'Confirm archive' : 'Confirm restore'}
            </button>
          </div>
        </section>
      </div>}

      {targetPickerOpen && <div className="gm-sheet-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setTargetPickerOpen(false); }}>
        <section className="gm-sheet" role="dialog" aria-modal="true" aria-labelledby="gm-sheet-title">
          <div className="gm-sheet-head">
            <div><span className="gm-sheet-eyebrow">BANAT TARGET</span><h3 id="gm-sheet-title">Choose a member</h3></div>
            <button type="button" className="gm-sheet-close" aria-label="Close member picker" onClick={() => setTargetPickerOpen(false)}><X size={18} /></button>
          </div>
          <label className="gm-search"><Search size={15} />
            <input autoFocus value={memberQuery} onChange={e => setMemberQuery(e.target.value)}
              placeholder={'Search ' + p.members.length + ' members'} aria-label="Search group members" />
          </label>
          <ul className="gm-members">
            {filteredMembers.map(m => <li key={m.user_id}>
              <button type="button" className={p.selectedTargetId === m.user_id ? 'is-picked' : ''}
                onClick={() => { p.onPickTarget(m.user_id); setTargetPickerOpen(false); }}>
                <span>{memberDisplayName(m)}</span>{p.selectedTargetId === m.user_id && <Check size={15} />}
              </button>
            </li>)}
            {!filteredMembers.length && <li className="gm-empty">No members found.</li>}
          </ul>
        </section>
      </div>}
    <div className="gm-refresh-actions">
      <button type="button" className="gm-btn gm-refresh" onClick={p.onRefresh} disabled={p.busy || p.cleaningCache}>
        <RotateCcw size={13} /> Refresh groups
      </button>
      <button type="button" className="gm-btn gm-clean-cache" onClick={p.onForceClean}
        disabled={p.busy || p.cleaningCache || p.locked}>
        <Trash2 size={13} /> {p.cleaningCache ? 'Cleaning…' : 'Force clean'}
      </button>
    </div>
    {p.cacheStatus && <p className="gm-note gm-cache-status" role="status" aria-live="polite">{p.cacheStatus}</p>}
  </div>;
}
