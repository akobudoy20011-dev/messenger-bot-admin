import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Check, Copy, Link2, Video } from 'lucide-react';

const CODE_PATTERN = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i;

function extractMeetCode(value: string): string | null {
  const input = value.trim();
  if (CODE_PATTERN.test(input)) return input.toLowerCase();

  try {
    const url = new URL(input.includes('://') ? input : `https://${input}`);
    if (!/(^|\\.)meet\\.google\\.com$/i.test(url.hostname)) return null;
    const code = url.pathname.split('/').filter(Boolean)[0] || '';
    return CODE_PATTERN.test(code) ? code.toLowerCase() : null;
  } catch {
    return null;
  }
}

function MeetroomPage({ code }: { code?: string }) {
  useEffect(() => { document.title = code ? 'Join a Google Meet | Meetroom' : 'Meetroom — Your meeting, your link'; }, [code]);
  const [source, setSource] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const customLink = useMemo(
    () => code ? `${window.location.origin}/${code}` : '',
    [code],
  );

  async function copyLink(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard access is unavailable. Copy the link manually.');
    }
  }

  function convertLink() {
    const meetCode = extractMeetCode(source);
    if (!meetCode) {
      setError('Paste a valid Google Meet link or a code in xxx-xxxx-xxx format.');
      return;
    }
    window.location.href = `/${meetCode}`;
  }

  if (code) {
    return (
      <main className="meetroom-shell">
        <div className="meetroom-topbar"><a className="meetroom-brand" href="/gmeet"><span className="meetroom-brand-mark"><Video size={19} /></span> meetroom</a><span className="meetroom-secure">PRIVATE MEETING LINK</span></div>
        <section className="meetroom-join-card">
          <div className="meetroom-orb"><Video size={32} /></div>
          <p className="meetroom-eyebrow">YOU'RE INVITED</p>
          <h1>Ready to join?</h1>
          <p className="meetroom-description">Your meeting is ready. Continue to Google Meet to join the conversation.</p>
          <div className="meetroom-code"><span>MEETING CODE</span><strong>{code}</strong></div>
          <a className="meetroom-primary" href={`https://meet.google.com/${code}`} rel="noopener noreferrer">Join meeting <ArrowUpRight size={18} /></a>
          <button className="meetroom-secondary" onClick={() => void copyLink(customLink)}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? 'Copied' : 'Copy meeting link'}</button>
          <p className="meetroom-footnote">You'll join on Google Meet. Camera and microphone permissions are handled by Google.</p>
        </section>
        <footer className="meetroom-footer">MEETROOM <span>·</span> A simpler way to share your meeting link</footer>
      </main>
    );
  }

  return (
    <main className="meetroom-shell">
      <div className="meetroom-topbar"><a className="meetroom-brand" href="/gmeet"><span className="meetroom-brand-mark"><Video size={19} /></span> meetroom</a><span className="meetroom-secure">LINK CONVERTER</span></div>
      <section className="meetroom-join-card meetroom-converter">
        <div className="meetroom-orb"><Link2 size={30} /></div>
        <p className="meetroom-eyebrow">YOUR MEETING, YOUR LINK</p>
        <h1>Make it yours.</h1>
        <p className="meetroom-description">Paste an existing Google Meet link and turn it into a clean, shareable Meetroom link.</p>
        <form className="meetroom-form" onSubmit={(event) => { event.preventDefault(); convertLink(); }}>
          <label htmlFor="meet-link">Google Meet link or meeting code</label>
          <input id="meet-link" autoComplete="url" placeholder="https://meet.google.com/abc-defg-hij" value={source} onChange={(event) => { setSource(event.target.value); setError(''); }} />
          {error && <p className="meetroom-error" role="alert">{error}</p>}
          <button className="meetroom-primary" type="submit">Create my link <ArrowUpRight size={18} /></button>
        </form>
        <p className="meetroom-footnote">This does not create a new meeting. Create your meeting in Google Meet first, then paste its link here.</p>
      </section>
      <footer className="meetroom-footer">MEETROOM <span>·</span> A simpler way to share your meeting link</footer>
    </main>
  );
}

export default MeetroomPage;
