import { useId, useState, type ReactNode } from 'react';
import './Compact.css';

// Only one section open at a time.
export function useOneOpen(initial: string | null = null) {
  const [open, setOpen] = useState<string | null>(initial);
  return {
    isOpen: (id: string) => open === id,
    toggle: (id: string) => setOpen(current => current === id ? null : id),
  };
}

export type AccordionController = ReturnType<typeof useOneOpen>;

type SectionProps = {
  id: string;
  title: string;
  status?: string;
  on?: boolean;
  hint?: string;
  acc: AccordionController;
  headerSwitch?: { checked: boolean; onChange: () => void; label: string; disabled?: boolean };
  children: ReactNode;
};

export function Section({ id, title, status, on, hint, acc, headerSwitch, children }: SectionProps) {
  const [showHint, setShowHint] = useState(false);
  const open = acc.isOpen(id);
  // useId keeps panel IDs unique even when multiple groups render the same section IDs.
  const panelId = `cp-panel-${useId()}`;

  return <section className={'cp-section' + (open ? ' is-open' : '')}>
    <div className="cp-head">
      <button
        type="button"
        className="cp-title"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => acc.toggle(id)}
      >
        <span className="cp-title-text">{title}</span>
        {status && !headerSwitch && <em className={on ? 'is-on' : ''} title={status}>{status}</em>}
        {!headerSwitch && <i aria-hidden="true">{open ? '−' : '+'}</i>}
      </button>
      {hint && <button
        type="button"
        className="cp-info"
        aria-label={'About ' + title}
        aria-expanded={showHint}
        onClick={event => {
          event.stopPropagation();
          setShowHint(value => !value);
        }}
      >i</button>}
      {headerSwitch && <button
        type="button"
        role="switch"
        aria-checked={headerSwitch.checked}
        aria-label={headerSwitch.label}
        className="gm-switch cp-header-switch"
        disabled={headerSwitch.disabled}
        onClick={event => {
          // Keep the quick toggle independent from the accordion header.
          event.stopPropagation();
          headerSwitch.onChange();
        }}
      ><span /></button>}
    </div>
    {showHint && hint && <p className="cp-hint">{hint}</p>}
    <div id={panelId} className="cp-body" hidden={!open}>{children}</div>
  </section>;
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="cp-row"><span>{label}</span><div>{children}</div></div>;
}

export function Stepper({ value, min, max, unit = '', onChange }: {
  value: number; min: number; max: number; unit?: string; onChange: (value: number) => void;
}) {
  return <div className="cp-stepper">
    <button type="button" aria-label="Decrease" disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>−</button>
    <b>{value}{unit}</b>
    <button type="button" aria-label="Increase" disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>+</button>
  </div>;
}
