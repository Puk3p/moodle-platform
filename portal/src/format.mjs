// Days and times as people in Romania read them.
const ZONE = 'Europe/Bucharest';

/** '2027-06-30' as '30 iunie 2027'. */
export const day = (isoDay) =>
  new Date(`${isoDay}T12:00:00Z`).toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: ZONE });

export const dateTime = (iso) =>
  new Date(iso).toLocaleString('ro-RO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: ZONE });

const dayOf = (time) => new Date(time).toLocaleDateString('sv-SE', { timeZone: ZONE });

/** A recent time as 'azi la 02:41' or 'ieri la 02:41', an older one with its date. */
export function ago(iso, now) {
  const time = new Date(iso).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone: ZONE });
  const days = Math.round((Date.parse(dayOf(now)) - Date.parse(dayOf(iso))) / 86_400_000);
  if (days === 0) return `azi la ${time}`;
  return days === 1 ? `ieri la ${time}` : `pe ${dateTime(iso)}`;
}

/** 'v1.10.0' as '1.10.0'. */
export const versionName = (version) => version.replace(/^v/, '');

/** '1 școală', '5 școli', '20 de școli'. */
export function count(n, one, many) {
  if (n === 1) return `1 ${one}`;
  const last = n % 100;
  return `${n} ${n === 0 || (last > 0 && last < 20) ? '' : 'de '}${many}`;
}
