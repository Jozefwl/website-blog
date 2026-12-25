// Small drawings for the buttons that pick a game. The game's name stands next to them, so they
// are hidden from screen readers.
const ICONS = {
  slots: (
    <>
      <path d="M27 11v7" stroke="#d8d8de" strokeWidth="2" strokeLinecap="round" />
      <circle cx="27" cy="9" r="3" fill="#e0323c" />
      <path d="M4 9a9 6 0 0 1 18 0v18H4z" fill="#c9a24a" />
      <rect x="6" y="11" width="14" height="9" rx="1" fill="#fbf5e6" />
      <path d="M10.7 11v9M15.3 11v9" stroke="#8a6420" />
      <path d="M22 18h5" stroke="#d8d8de" strokeWidth="2" />
      <circle cx="8.3" cy="15.5" r="1.5" fill="#c0262d" />
      <circle cx="13" cy="15.5" r="1.5" fill="#c0262d" />
      <circle cx="17.7" cy="15.5" r="1.5" fill="#c0262d" />
      <rect x="8" y="23" width="10" height="2.5" rx="1" fill="#4a2712" />
    </>
  ),
  blackjack: (
    <>
      <rect x="5" y="6" width="14" height="20" rx="2" fill="#fdfcf8" stroke="#2a170a" transform="rotate(-10 12 16)" />
      <path d="M12 12l3 4-3 4-3-4z" fill="#c0262d" transform="rotate(-10 12 16)" />
      <rect x="14" y="7" width="14" height="20" rx="2" fill="#fdfcf8" stroke="#2a170a" transform="rotate(10 21 17)" />
      <path d="M21 12c3 3 4.5 4 4.5 6 0 2-2.5 2.6-3.7 1l.9 3h-3.400l.9-3c-1.2 1.6-3.7 1-3.7-1 0-2 1.5-3 4.5-6z" fill="#14161c" transform="rotate(10 21 17)" />
    </>
  ),
  roulette: (
    <>
      <circle cx="16" cy="16" r="14" fill="#6d3d1b" stroke="#c9a24a" strokeWidth="1.5" />
      <circle cx="16" cy="16" r="9" fill="none" stroke="#16181d" strokeWidth="6" />
      <circle cx="16" cy="16" r="9" fill="none" stroke="#c0262d" strokeWidth="6" strokeDasharray="4.71" />
      <circle cx="16" cy="16" r="5" fill="#4a2712" stroke="#c9a24a" />
      <circle cx="16" cy="16" r="2" fill="#c9a24a" />
      <circle cx="21" cy="8" r="2" fill="#fff" />
    </>
  ),
};

export default function GameIcon({ id }) {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" fill="none" aria-hidden="true">
      {ICONS[id]}
    </svg>
  );
}
