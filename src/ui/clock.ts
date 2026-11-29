// "Now", with a dev-only override (?date=YYYY-MM-DD) for testing dailies and
// streaks without touching the system clock.

let override: Date | null = null;

if (import.meta.env.DEV && typeof location !== 'undefined') {
  const q = new URLSearchParams(location.search).get('date');
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) {
    const [y, m, d] = q.split('-').map(Number);
    override = new Date(y, m - 1, d, 12, 0, 0);
  }
}

export function now(): Date {
  if (!override) return new Date();
  const real = new Date();
  const d = new Date(override);
  d.setHours(real.getHours(), real.getMinutes(), real.getSeconds(), real.getMilliseconds());
  return d;
}
