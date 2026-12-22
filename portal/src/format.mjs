// Days and times as people in Romania read them.
const ZONE = 'Europe/Bucharest';

/** '2027-06-30' as '30 iunie 2027'. */
export const day = (isoDay) =>
  new Date(`${isoDay}T12:00:00Z`).toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: ZONE });

export const dateTime = (iso) =>
  new Date(iso).toLocaleString('ro-RO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: ZONE });
