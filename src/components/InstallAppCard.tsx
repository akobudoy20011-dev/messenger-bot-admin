import { useEffect, useState } from 'react';
import { Download, Share, Smartphone } from 'lucide-react';

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

function isIosDevice() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

export default function InstallAppCard() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    setInstalled(isStandalone());
    setIos(isIosDevice());

    const handlePrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handlePrompt);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handlePrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const install = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') setInstalled(true);
    setInstallPrompt(null);
  };

  if (installed) return null;

  return (
    <aside className="mb-4 rounded-2xl border border-amber-200/15 bg-gradient-to-br from-amber-200/[.07] via-black/20 to-white/[.02] p-4" aria-label="Install ECLIPSE app">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-200/20 bg-amber-200/[.08] text-amber-100">
          <Smartphone size={19} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[9px] uppercase tracking-[.2em] text-amber-100/60">ECLIPSE APP</p>
          <h3 className="mt-1 text-sm font-semibold text-white/90">Install on this device</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-white/50">Add the Command Center to your home screen for a standalone, app-like experience. Your dashboard stays online and updates from the website.</p>
        </div>
      </div>

      {ios ? (
        <div className="mt-3 rounded-xl border border-white/[.07] bg-black/20 p-3">
          <p className="flex items-center gap-2 text-xs font-medium text-white/80"><Share size={14} /> On iPhone or iPad</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-[11px] leading-relaxed text-white/55">
            <li>Open this dashboard in <strong className="text-white/80">Safari</strong>.</li>
            <li>Tap the Share button.</li>
            <li>Choose <strong className="text-white/80">Add to Home Screen</strong>.</li>
            <li>Tap <strong className="text-white/80">Add</strong>.</li>
          </ol>
          <p className="mt-2 text-[10px] text-white/35">If you opened this inside another app, use Safari instead.</p>
        </div>
      ) : installPrompt ? (
        <button type="button" onClick={() => void install()} className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-amber-100/20 bg-amber-100/[.12] px-4 py-2 text-xs font-semibold text-amber-50 transition hover:bg-amber-100/[.18]">
          <Download size={15} /> Install ECLIPSE
        </button>
      ) : (
        <div className="mt-3 rounded-xl border border-white/[.07] bg-black/20 p-3">
          <p className="text-xs font-medium text-white/80">On Android</p>
          <p className="mt-1 text-[11px] leading-relaxed text-white/55">In Chrome, tap the three-dot menu and choose <strong className="text-white/80">Install app</strong> or <strong className="text-white/80">Add to Home screen</strong>.</p>
        </div>
      )}
    </aside>
  );
}
