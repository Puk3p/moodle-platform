// What is wrong with a school's server, from its last report.
import { day, versionName } from './format.mjs';
import { daysLeft, licenseState, WARN_DAYS } from './licenses.mjs';

/** A server reports every night, so two missed nights mean something happened to it. */
export const SILENT_AFTER = 50 * 3600 * 1000;

/**
 * The problems of a school, each with a key that stays the same while the problem does: the owner is
 * told about a key once.
 */
export function problemsOf(school, now) {
  const problems = [];
  const { report } = school;
  const license = licenseState(school, now);
  const left = daysLeft(school, now);

  // The owner's own doing; its server is refused, so what it last said means nothing.
  if (license === 'blocked') return problems;
  if (license === 'expired') {
    problems.push({ key: `expired:${school.validUntil}`, text: `Licența a expirat pe ${day(school.validUntil)}` });
  } else if (left <= WARN_DAYS) {
    problems.push({ key: `expires:${school.validUntil}`, text: `Licența expiră pe ${day(school.validUntil)}` });
  }
  if (!school.server || !report) return problems;

  if (now - Date.parse(report.at) > SILENT_AFTER && report.autoUpdate) {
    problems.push({ key: `silent:${report.at}`, text: 'Serverul nu a mai dat niciun semn de peste două zile' });
  }
  if (!report.works) {
    problems.push({ key: 'down', text: 'Platforma nu răspunde pe server' });
  }
  if (report.failedVersion) {
    problems.push({
      key: `failed:${report.failedVersion}`,
      text: `Actualizarea la ${versionName(report.failedVersion)} nu a mers; a rămas pe ${versionName(report.version)}`,
    });
  }
  return problems;
}

/** Once a day: one email to the owners about the problems they were not told about yet. */
export async function tellOwners({ store, mail, config, now }) {
  const lines = [];
  const changes = [];
  for (const school of await store.listSchools()) {
    const problems = problemsOf(school, now());
    const told = school.told ?? [];
    const fresh = problems.filter((p) => !told.includes(p.key));
    if (fresh.length) {
      lines.push(`${school.name}\n${fresh.map((p) => `  - ${p.text}`).join('\n')}\n  ${config.url}/scoli/${school.id}`);
    }
    const keys = problems.map((p) => p.key);
    // Also forgets the solved ones, so that they are told about again if they come back.
    if (keys.join() !== told.join()) changes.push([school.id, { told: keys }]);
  }
  if (lines.length) {
    await mail.send({
      to: config.admins,
      subject: lines.length === 1 ? 'O școală are nevoie de atenție' : `${lines.length} școli au nevoie de atenție`,
      text: `${lines.join('\n\n')}\n`,
    });
  }
  // After the email: if it fails, the next run tries again.
  for (const [id, change] of changes) await store.updateSchool(id, change);
  return lines.length;
}
