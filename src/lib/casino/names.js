// Shared by the website and the casino server, so both agree on what a name and a PIN are.
// Latin letters with accents, digits, space, - and _; at least one letter or digit.
const NAME = /^(?=.*[\p{Script=Latin}0-9])[\p{Script=Latin}0-9 _-]{2,20}$/u;
const PIN = /^[0-9]{4}$/;

// { name, key }, or null for something that is not a name. Two names with the same key are the same player.
export function cleanName(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.normalize('NFC').trim();
  if (!NAME.test(trimmed)) return null;
  const name = trimmed.replace(/ +/g, ' ');
  return { name, key: name.toLowerCase() };
}

export const isPin = (raw) => typeof raw === 'string' && PIN.test(raw);
