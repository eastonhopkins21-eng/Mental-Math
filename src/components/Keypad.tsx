import type { ReactNode } from 'react';

export type KeyName = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | '-' | 'back' | 'enter';

type Props = {
  onKey: (k: KeyName) => void;
  disabled?: boolean;
  enterLabel?: string;
};

type KeyProps = {
  k: KeyName;
  onKey: (k: KeyName) => void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
  label?: string;
};

function Key({ k, onKey, disabled, children, className = '', label }: KeyProps) {
  return (
    <button
      type="button"
      aria-label={label ?? String(children)}
      disabled={disabled}
      // pointerdown, not click: no 300ms delay, feels instant
      onPointerDown={(e) => {
        e.preventDefault();
        if (!disabled) onKey(k);
      }}
      // keyboard activation of a focused key (Space/Enter) for accessibility
      onClick={(e) => {
        if (e.detail === 0 && !disabled) onKey(k);
      }}
      className={`flex select-none items-center justify-center rounded-lg bg-key text-[26px] font-semibold text-fg transition-colors duration-75 active:bg-key-press disabled:opacity-40 ${className}`}
    >
      {children}
    </button>
  );
}

/**
 * Custom number pad — there is no <input>, so iOS never opens its own keyboard
 * or zooms/jumps the viewport.
 */
export default function Keypad({ onKey, disabled, enterLabel = 'Enter' }: Props) {
  const p = { onKey, disabled };
  return (
    <div className="grid h-[min(38vh,290px)] w-full grid-cols-4 grid-rows-4 gap-1.5" role="group" aria-label="Number pad">
      <Key k="1" {...p}>1</Key>
      <Key k="2" {...p}>2</Key>
      <Key k="3" {...p}>3</Key>
      <Key k="back" label="Backspace" className="row-span-2" {...p}>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z" />
          <line x1="18" y1="9" x2="12" y2="15" />
          <line x1="12" y1="9" x2="18" y2="15" />
        </svg>
      </Key>
      <Key k="4" {...p}>4</Key>
      <Key k="5" {...p}>5</Key>
      <Key k="6" {...p}>6</Key>
      <Key k="7" {...p}>7</Key>
      <Key k="8" {...p}>8</Key>
      <Key k="9" {...p}>9</Key>
      <Key k="enter" label="Enter" className="row-span-2 !bg-accent !text-[17px] !text-accent-fg active:opacity-80" {...p}>
        {enterLabel}
      </Key>
      <Key k="." label="Decimal point" {...p}>.</Key>
      <Key k="0" {...p}>0</Key>
      <Key k="-" label="Minus" {...p}>−</Key>
    </div>
  );
}
