// Minimal IANA-timezone helpers built on Intl (no dependencies).
export function isValidTz(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

const fmtCache = new Map();
function fmt(tz) {
  if (!fmtCache.has(tz)) {
    fmtCache.set(tz, new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    }));
  }
  return fmtCache.get(tz);
}

export function localParts(date, tz = 'UTC') {
  const p = Object.fromEntries(fmt(tz).formatToParts(date).map((x) => [x.type, x.value]));
  const y = +p.year, m = +p.month, d = +p.day;
  return { y, m, d, h: +p.hour, min: +p.minute, dow: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

function offsetMinutes(date, tz) {
  const { y, m, d, h, min } = localParts(date, tz);
  const asUtc = Date.UTC(y, m - 1, d, h, min);
  const real = Math.floor(date.getTime() / 60000) * 60000;
  return Math.round((asUtc - real) / 60000);
}

// Local wall-clock time in `tz` -> UTC Date (handles DST by re-checking the offset)
export function zonedToUtc(y, m, d, h, min, tz = 'UTC') {
  const guess = Date.UTC(y, m - 1, d, h, min);
  const off1 = offsetMinutes(new Date(guess), tz);
  let t = guess - off1 * 60000;
  const off2 = offsetMinutes(new Date(t), tz);
  if (off2 !== off1) t = guess - off2 * 60000;
  return new Date(t);
}

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (date, tz) => { const l = localParts(date, tz); return `${l.y}-${pad(l.m)}-${pad(l.d)}`; };

// Monday-based week key (the local date of that week's Monday)
export function weekKey(date, tz) {
  const l = localParts(date, tz);
  const monday = new Date(Date.UTC(l.y, l.m - 1, l.d - ((l.dow + 6) % 7)));
  return `${monday.getUTCFullYear()}-${pad(monday.getUTCMonth() + 1)}-${pad(monday.getUTCDate())}`;
}

// Calendar day offset from a base local date -> {y,m,d,dow}
export function addLocalDays(base, n) {
  const t = new Date(Date.UTC(base.y, base.m - 1, base.d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), dow: t.getUTCDay() };
}
