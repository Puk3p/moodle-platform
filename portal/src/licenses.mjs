// License codes and what a school's license allows.
import { createHash, randomBytes, randomInt } from 'node:crypto';

// Without letters and digits that look alike, since people type these.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const GROUPS = 5;

/** A new code, such as MDL-7K3QX-...; 25 characters, about 123 bits. */
export function newCode() {
  const group = () => Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return ['MDL', ...Array.from({ length: GROUPS }, group)].join('-');
}

/** Only the hash of a code is kept, so whoever reads the table cannot use the licenses in it. */
export const hash = (secret) => createHash('sha256').update(secret).digest('hex');

export const hashCode = (code) => hash(String(code).trim().toUpperCase());

/** The end of a code, to tell which one a school has. */
export const hintOf = (code) => code.slice(-5);

export const newSecret = () => randomBytes(32).toString('base64url');

/** The day it is in Romania, where licenses end at the end of their last day. */
export const today = (now) => new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' });

/** 'valid', 'expired' or 'blocked'. */
export function licenseState(school, now) {
  if (school.blocked) return 'blocked';
  return school.validUntil >= today(now) ? 'valid' : 'expired';
}

/** How long before its end a license starts to be a problem. */
export const WARN_DAYS = 30;

/** Days until the license ends: 0 on its last day, negative after. */
export const daysLeft = (school, now) =>
  Math.round((Date.parse(school.validUntil) - Date.parse(today(now))) / 86_400_000);

/** The end a new license is given if the owner chooses no other. */
export function aYearFrom(now) {
  const end = new Date(`${today(now)}T00:00:00Z`);
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  return end.toISOString().slice(0, 10);
}
