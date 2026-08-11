/* Formatting helpers — tabular, human-friendly. */

export function ms(v, decimals = 0) {
  if (v == null || Number.isNaN(v)) return '—';
  return Number(v).toFixed(decimals) + ' ms';
}

export function score(v) {
  if (v == null || Number.isNaN(v)) return '—';
  return Math.round(v).toLocaleString();
}

export function num(v, decimals = 1) {
  if (v == null || Number.isNaN(v)) return '—';
  return Number(v).toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function signed(v, decimals = 0) {
  if (v == null || Number.isNaN(v)) return '—';
  const s = v > 0 ? '+' : '';
  return s + Number(v).toFixed(decimals);
}

export function pct(v, decimals = 0) {
  if (v == null || Number.isNaN(v)) return '—';
  return Number(v).toFixed(decimals) + '%';
}

export function relDate(ts) {
  const d = Date.now() - ts;
  const sec = d / 1000;
  if (sec < 60) return 'just now';
  const min = sec / 60;
  if (min < 60) return Math.floor(min) + 'm ago';
  const hr = min / 60;
  if (hr < 24) return Math.floor(hr) + 'h ago';
  const day = hr / 24;
  if (day < 7) return Math.floor(day) + 'd ago';
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
