import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, MessageCircle, Send, X } from 'lucide-react';
import './LiveChat.css';

type ChatMessage = {
  seq: number;
  message_id?: string | null;
  sender_id?: string | null;
  text: string;
  attachments?: { type: string }[];
  reply_to?: string | null;
  own?: boolean;
  at: number;
};

type Props = {
  threadId: string;
  groupName: string;
  memberCount: number;
  disabled?: boolean;
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
  onClose: () => void;
};

export default function LiveChat({ threadId, groupName, memberCount, disabled = false, request, onClose }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [connected, setConnected] = useState(false);
  const [pollMs, setPollMs] = useState(5000);
  const [newCount, setNewCount] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(false);
  const seqRef = useRef(0);
  const lastActivityRef = useRef(0);
  const firstLoadRef = useRef(true);
  const pollMsRef = useRef(5000);
  const changePollMs = useCallback((value: number) => { pollMsRef.current = value; setPollMs(value); }, []);

  const closeChat = useCallback(() => {
    activeRef.current = false;
    onClose();
  }, [onClose]);

  useEffect(() => {
    let timer: number | undefined;
    let disposed = false;
    let opened = false;
    let reconnecting = false;
    let pollInFlight = false;
    let poll: () => Promise<void>;
    const reconnect = async () => {
      if (disposed || !activeRef.current || reconnecting || document.visibilityState === 'hidden') return;
      reconnecting = true;
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
      activeRef.current = false;
      setConnected(false);
      try {
        // A hidden tab does not renew the server lease. Release the old subscription
        // before opening a fresh one so returning from sleep cannot leave a stale lease.
        if (opened) {
          try {
            await request('/api/dashboard/groups/' + encodeURIComponent(threadId) + '/chat/close', 'POST');
          } catch (_) {
            // Still attempt to recover; an expired server lease is cleaned up there.
          }
          opened = false;
        }
        await request('/api/dashboard/groups/' + encodeURIComponent(threadId) + '/chat/open', 'POST');
        opened = true;
        if (disposed) {
          opened = false;
          void request('/api/dashboard/groups/' + encodeURIComponent(threadId) + '/chat/close', 'POST').catch(() => {});
          return;
        }
        activeRef.current = true;
        lastActivityRef.current = Date.now();
        setError('');
        void poll();
      } catch (e) {
        if (!disposed) {
          setConnected(false);
          setError(e instanceof Error ? e.message : 'Could not reconnect chat.');
        }
      } finally {
        reconnecting = false;
      }
    };
    poll = async () => {
      timer = undefined;
      if (disposed || !activeRef.current || pollInFlight) return;
      pollInFlight = true;
      // Do not run fake "polls" in the background: they cannot renew the server lease.
      // The visibility handler reopens the subscription when the tab becomes visible.
      if (document.visibilityState === 'hidden') return;
      try {
        const payload = await request('/api/dashboard/groups/' + encodeURIComponent(threadId) + '/chat?after=' + seqRef.current);
        if (disposed || !activeRef.current) { pollInFlight = false; return; }
        const incoming = Array.isArray(payload.messages) ? payload.messages as ChatMessage[] : [];
        // Advance the cursor even when the buffer has evicted older messages. Otherwise
        // the client can repeatedly request a sequence the server can no longer return.
        const latestSeq = Number(payload.latest_seq);
        if (Number.isFinite(latestSeq) && latestSeq >= 0) seqRef.current = Math.max(seqRef.current, latestSeq);
        if (incoming.length) {
          seqRef.current = Math.max(seqRef.current, ...incoming.map(m => Number(m.seq) || 0));
          lastActivityRef.current = Date.now();
          setMessages(current => {
            const known = new Set(current.map(m => m.seq));
            return [...current, ...incoming.filter(m => !known.has(m.seq))].slice(-100);
          });
          if (!firstLoadRef.current) setNewCount(n => n + incoming.length);
          firstLoadRef.current = false;
          changePollMs(2000);
        } else if (Date.now() - lastActivityRef.current > 30000) {
          changePollMs(5000);
        }
        setConnected(true);
        setError('');
      } catch (e) {
        if (!disposed && activeRef.current) {
          setConnected(false);
          const message = e instanceof Error ? e.message : 'Could not load messages.';
          setError(message);
          // Recover automatically if the server expired this chat's subscription.
          if (message.toLowerCase().includes('open the chat before polling')) {
            void reconnect();
          }
        }
      }
      pollInFlight = false;
      if (!disposed && activeRef.current && document.visibilityState !== 'hidden') timer = window.setTimeout(poll, pollMsRef.current);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && activeRef.current) void reconnect();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    const open = async () => {
      try {
        await request('/api/dashboard/groups/' + encodeURIComponent(threadId) + '/chat/open', 'POST');
        opened = true;
        if (disposed) {
          opened = false;
          void request('/api/dashboard/groups/' + encodeURIComponent(threadId) + '/chat/close', 'POST').catch(() => {});
          return;
        }
        activeRef.current = true;
        lastActivityRef.current = Date.now();
        void poll();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not open chat.');
      }
    };
    void open();
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      activeRef.current = false;
      if (timer !== undefined) window.clearTimeout(timer);
      // Closing the overlay releases the server-side subscription and drops its in-memory buffer.
      if (opened) void request('/api/dashboard/groups/' + encodeURIComponent(threadId) + '/chat/close', 'POST').catch(() => {});
    };
  }, [threadId, request, changePollMs]);

  useEffect(() => {
    if (!listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
    setNewCount(0);
  }, [messages.length]);

  const send = async () => {
    const value = text.trim();
    if (!value || sending || disabled || !activeRef.current) return;
    setSending(true);
    setError('');
    try {
      await request('/api/dashboard/groups/' + encodeURIComponent(threadId) + '/chat/send', 'POST', { text: value });
      setText('');
      lastActivityRef.current = Date.now();
      setPollMs(2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Message failed to send.');
    } finally {
      setSending(false);
    }
  };

  return <div className="lc-overlay" role="dialog" aria-modal="true" aria-label={'Chat with ' + groupName}>
    <section className="lc-window">
      <header className="lc-header">
        <button type="button" className="lc-back-button" aria-label="Back to groups" title="Back to groups" onClick={closeChat}><ArrowLeft size={19} /><span>Back</span></button>
        <div className="lc-heading"><strong>{groupName || 'Group chat'}</strong><span>{memberCount} members · <i className={connected ? 'is-live' : ''} />{connected ? 'Connected' : 'Connecting…'}</span></div>
        <button type="button" className="lc-icon-button" aria-label="Close chat" title="Close chat and stop chat polling" onClick={closeChat}><X size={19} /></button>
      </header>
      <div className="lc-data-note"><MessageCircle size={13} /> Polls every {pollMs / 1000}s while active; pauses when hidden and reconnects when visible. Closing stops polling and clears temporary chat history.</div>
      {error && <div className="lc-error" role="alert">{error}</div>}
      <div className="lc-messages" ref={listRef} onScroll={() => { if (listRef.current && listRef.current.scrollHeight - listRef.current.scrollTop - listRef.current.clientHeight < 30) setNewCount(0); }}>
        {!messages.length && <div className="lc-empty"><MessageCircle size={24} /><strong>No messages yet</strong><span>New messages appear while this chat is open.</span></div>}
        {messages.map((m, i) => {
          const own = Boolean(m.own || m.sender_id === 'dashboard');
          return <div key={m.seq + ':' + i} className={'lc-row ' + (own ? 'is-own' : '')}>
            <div className="lc-bubble">
              {m.text && <p>{m.text}</p>}
              {m.attachments?.map((a, n) => <span className="lc-attachment" key={n}>[{a.type || 'attachment'}]</span>)}
              <time>{new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
            </div>
          </div>;
        })}
      </div>
      {newCount > 0 && <button type="button" className="lc-new" onClick={() => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; setNewCount(0); }}>{newCount} new message{newCount === 1 ? '' : 's'}</button>}
      <form className="lc-composer" onSubmit={e => { e.preventDefault(); void send(); }}>
        <input value={text} onChange={e => setText(e.target.value)} maxLength={2000} placeholder={disabled ? 'Unlock the dashboard to send' : 'Message this group…'} disabled={disabled || sending || !connected} aria-label="Message text" />
        <button type="submit" disabled={disabled || sending || !connected || !text.trim()} aria-label="Send message"><Send size={17} /></button>
      </form>
    </section>
  </div>;
}
