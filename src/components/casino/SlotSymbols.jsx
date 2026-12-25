// The slot machine's server parts, drawn once as <symbol>s and reused by every cell.
export function SymbolDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <linearGradient id="slot-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff0b0" />
          <stop offset=".5" stopColor="#e8b93c" />
          <stop offset="1" stopColor="#8f5f0b" />
        </linearGradient>
        <linearGradient id="slot-steel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c9d0dc" />
          <stop offset="1" stopColor="#646d7d" />
        </linearGradient>
        <radialGradient id="slot-red" cx=".35" cy=".3" r=".8">
          <stop offset="0" stopColor="#ffd0d0" />
          <stop offset=".35" stopColor="#ff4545" />
          <stop offset="1" stopColor="#8f0d12" />
        </radialGradient>
        <symbol id="slot-cpu" viewBox="0 0 64 64">
          <path
            d="M18 5v54M27.5 5v54M36.5 5v54M46 5v54M5 18h54M5 27.5h54M5 36.5h54M5 46h54"
            stroke="#c08a1e"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <rect x="11" y="11" width="42" height="42" rx="5" fill="#1b56c9" />
          <rect x="18" y="18" width="28" height="28" rx="3" fill="url(#slot-steel)" />
          <path d="M23 25h18M23 32h12" stroke="#2b3242" strokeWidth="3" strokeLinecap="round" />
        </symbol>
        <symbol id="slot-ram" viewBox="0 0 64 64">
          <rect x="3" y="17" width="58" height="28" rx="3" fill="#15803d" stroke="#0a4a22" strokeWidth="2" />
          <path d="M8 22h10v13H8zM21 22h10v13H21zM34 22h10v13H34zM47 22h10v13H47z" fill="#14181f" />
          <path d="M8 42v7M14 42v7M20 42v7M26 42v7M36 42v7M42 42v7M48 42v7M54 42v7" stroke="#c08a1e" strokeWidth="4" />
        </symbol>
        <symbol id="slot-drive" viewBox="0 0 64 64">
          <rect x="11" y="4" width="42" height="56" rx="5" fill="url(#slot-steel)" stroke="#2b3242" strokeWidth="2" />
          <circle cx="32" cy="27" r="17" fill="#eef1f6" stroke="#59627a" strokeWidth="2" />
          <circle cx="32" cy="27" r="5" fill="#59627a" />
          <path d="M46 50L33 30" stroke="#f59e0b" strokeWidth="5" strokeLinecap="round" />
          <circle cx="19" cy="53" r="3" fill="#22c55e" />
        </symbol>
        <symbol id="slot-led" viewBox="0 0 64 64">
          <path d="M25 46v15M39 46v12" stroke="#7d8696" strokeWidth="4" strokeLinecap="round" />
          <path d="M15 42V24a17 17 0 0 1 34 0v18z" fill="url(#slot-red)" />
          <rect x="11" y="40" width="42" height="8" rx="3" fill="#b3171d" />
          <ellipse cx="25" cy="21" rx="4" ry="8" fill="#fff" opacity=".65" />
        </symbol>
        <symbol id="slot-fan" viewBox="0 0 64 64">
          <rect x="4" y="4" width="56" height="56" rx="8" fill="#232a38" stroke="#0a0d13" strokeWidth="2" />
          <circle cx="32" cy="32" r="25" fill="#0b0e15" />
          {[0, 72, 144, 216, 288].map((deg) => (
            <path key={deg} d="M32 32C24 22 27 10 36 8c8 6 7 16-4 24z" fill="#22b8d3" transform={`rotate(${deg} 32 32)`} />
          ))}
          <circle cx="32" cy="32" r="7" fill="#dfe6f0" />
        </symbol>
        <symbol id="slot-screw" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="28" fill="url(#slot-gold)" stroke="#6f4a06" strokeWidth="3" />
          <circle cx="32" cy="32" r="21" fill="none" stroke="#fff2b8" strokeWidth="2" opacity=".7" />
          <path d="M32 17v30M17 32h30" stroke="#6f4a06" strokeWidth="8" strokeLinecap="round" transform="rotate(20 32 32)" />
        </symbol>
      </defs>
    </svg>
  );
}

// With a `label` it is an image for screen readers, without one it is decoration.
export default function SlotSymbol({ id, label }) {
  return (
    <svg viewBox="0 0 64 64" data-symbol={id} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <use href={`#slot-${id}`} />
    </svg>
  );
}
