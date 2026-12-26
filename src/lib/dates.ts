/** Fechas y horas para mostrar. `timeZone` sin valor es la zona horaria del navegador. */

/** Un día suelto (AAAA-MM-DD) no tiene hora: se coloca a mediodía UTC para que ninguna zona lo mueva de fecha. */
const toDate = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? { date: new Date(`${d}T12:00:00Z`), zone: "UTC" } : { date: new Date(d), zone: undefined });

function format(d: string | null | undefined, options: Intl.DateTimeFormatOptions, timeZone?: string) {
  if (!d) return "—";
  const { date, zone } = toDate(d);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en-US", { ...options, timeZone: zone ?? timeZone }).format(date);
}

export const formatTime = (iso?: string | null, timeZone?: string) => format(iso, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, timeZone);
export const formatDay = (d?: string | null, timeZone?: string) => format(d, { month: "short", day: "numeric" }, timeZone);
export const formatLongDay = (d?: string | null, timeZone?: string) => format(d, { weekday: "short", month: "short", day: "numeric", year: "numeric" }, timeZone);
export const formatDateTime = (iso?: string | null, timeZone?: string) => format(iso, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, timeZone);

/** Suma días a una fecha AAAA-MM-DD. */
export const addDays = (day: string, n: number) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export function timeAgo(iso?: string | null): string {
  const min = Math.round((Date.now() - Date.parse(iso ?? "")) / 60_000);
  if (!Number.isFinite(min)) return "—";
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return `${Math.round(min / 1440)} days ago`;
}
