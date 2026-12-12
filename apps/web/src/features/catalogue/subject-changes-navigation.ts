import type { CandidateSessionLease } from '../../subject/candidate-lifetime';
import { isLocale } from '../../paraglide/runtime.js';
import { subjectHref } from '../../subject/subject-href';
import type { ChangesPage } from './subject-changes';

export type ChangePageHistory = { addresses: (string | undefined)[]; truncated: boolean };
export const changePageHistoryLimit = 5;
export function firstChangePage(): ChangePageHistory {
  return { addresses: [undefined], truncated: false };
}
export function appendChangePage(history: ChangePageHistory, cursor: string): ChangePageHistory {
  if (!cursor || cursor.length > 4096 || history.addresses.at(-1) === cursor) return history;
  const addresses = [...history.addresses, cursor];
  const truncated = history.truncated || addresses.length > changePageHistoryLimit;
  if (addresses.length > changePageHistoryLimit) addresses.shift();
  return { addresses, truncated };
}
export function validChangePageHistory(value: unknown): value is ChangePageHistory {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const history = value as ChangePageHistory;
  return (
    Object.keys(history).every((key) => key === 'addresses' || key === 'truncated') &&
    Array.isArray(history.addresses) &&
    history.addresses.length > 0 &&
    history.addresses.length <= changePageHistoryLimit &&
    history.addresses.every(
      (cursor) => cursor === undefined || (typeof cursor === 'string' && cursor.length <= 4096),
    ) &&
    typeof history.truncated === 'boolean'
  );
}

export type CurrentCandidateAddress = { subject: string; property: string; candidate: string; context: string };
export type CurrentCorrectionAddress =
  | { kind: 'subject'; subject: string }
  | { kind: 'terms'; subject: string }
  | { kind: 'property'; subject: string; property: string; context: string };
type SubjectChangesAddress = CurrentCandidateAddress | CurrentCorrectionAddress;
export type SubjectChangesReturn = {
  id: string;
  subject: string;
  href: string;
  locale: string;
  history: ChangePageHistory;
  revision: number;
  address: SubjectChangesAddress;
  lease: CandidateSessionLease;
};
type StoredReturn = SubjectChangesReturn & { key: string; stop: () => void; destination: 'list' | 'revision' };
let stored: StoredReturn | undefined;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type SubjectRevisionAddress = { id: string; revision: number };

export function subjectRevisionNumber(value: unknown): number | undefined {
  const number = typeof value === 'string' && /^[1-9][0-9]{0,15}$/.test(value) ? Number(value) : value;
  return typeof number === 'number' && Number.isSafeInteger(number) && number > 0 ? number : undefined;
}

/** Only an admitted public Subject address and its exact revision can cross visits. */
export function subjectRevisionHref(
  page: Pick<ChangesPage, 'id' | 'title' | 'href'>,
  locale: string,
  address: SubjectRevisionAddress,
): string | undefined {
  if (!isLocale(locale) || !uuid.test(page.id) || address.id !== page.id) return;
  const revision = subjectRevisionNumber(address.revision);
  const canonical = subjectHref({ id: page.id, label: page.title.text }, locale).href;
  if (revision === undefined || page.href !== canonical) return;
  return `${canonical}/changes?revision=${revision}`;
}

function clear(key?: string) {
  if (!stored || (key && stored.key !== key)) return;
  const previous = stored;
  stored = undefined;
  previous.stop();
}
function validAddress(address: CurrentCandidateAddress) {
  return (
    uuid.test(address.subject) &&
    uuid.test(address.candidate) &&
    uuid.test(address.context) &&
    !!address.property &&
    address.property.length <= 256
  );
}
function validReturnAddress(address: SubjectChangesAddress) {
  if ('kind' in address) {
    if (!uuid.test(address.subject)) return false;
    return (
      address.kind === 'subject' ||
      address.kind === 'terms' ||
      (!!address.property && address.property.length <= 256 && uuid.test(address.context))
    );
  }
  return validAddress(address);
}
function safeSubjectReturnHref(href: string, subject: string, locale: string) {
  if (
    !href.startsWith('/') ||
    href.startsWith('//') ||
    href.includes('\\') ||
    /[\r\n?#]/.test(href) ||
    /%(?:2f|5c|25|0[0-9a-f]|1[0-9a-f]|7f)/i.test(href)
  )
    return false;
  try {
    const target = new URL(href, 'https://rezics.invalid');
    const parts = target.pathname.split('/');
    return (
      target.origin === 'https://rezics.invalid' &&
      parts.length === 6 &&
      decodeURIComponent(parts[1] ?? '') === locale &&
      parts[2] === 'subjects' &&
      decodeURIComponent(parts[3] ?? '') === subject &&
      !!parts[4] &&
      parts[5] === 'changes'
    );
  } catch {
    return false;
  }
}

export function saveSubjectChangesReturn(
  visit: SubjectChangesReturn,
  destination: 'list' | 'revision' = 'list',
): boolean {
  clear();
  if (
    !visit.lease.current() ||
    !uuid.test(visit.id) ||
    visit.subject !== visit.id ||
    !safeSubjectReturnHref(visit.href, visit.subject, visit.locale) ||
    !visit.locale ||
    !Number.isSafeInteger(visit.revision) ||
    visit.revision < 1 ||
    !validChangePageHistory(visit.history) ||
    !validReturnAddress(visit.address) ||
    visit.address.subject !== visit.subject
  )
    return false;
  const key = crypto.randomUUID();
  const stop = visit.lease.subscribe(() => {
    if (stored?.key === key && !visit.lease.current()) clear(key);
  });
  // Only append the checked revision to a validated, query-free history path.
  const href = destination === 'revision' ? `${visit.href}?revision=${visit.revision}` : visit.href;
  stored = { ...visit, href, key, stop, destination };
  return true;
}
function currentReturn(reader: string, locale: string) {
  if (!stored) return undefined;
  if (!stored.lease.current() || stored.lease.reader !== reader || stored.locale !== locale) {
    clear(stored.key);
    return undefined;
  }
  return stored;
}

export function subjectChangesReturnForReview(
  address: CurrentCandidateAddress,
  reader: string,
  locale: string,
): SubjectChangesReturn | undefined {
  const visit = currentReturn(reader, locale);
  if (!visit || !validAddress(address) || 'kind' in visit.address) return undefined;
  const saved = visit.address;
  return saved.subject === address.subject &&
    saved.property === address.property &&
    saved.candidate === address.candidate &&
    saved.context === address.context
    ? visit
    : undefined;
}

export function subjectChangesReturnForCorrection(
  address: CurrentCorrectionAddress,
  reader: string,
  locale: string,
): SubjectChangesReturn | undefined {
  const visit = currentReturn(reader, locale);
  if (!visit || !validReturnAddress(address) || !('kind' in visit.address)) return undefined;
  const saved = visit.address;
  if (saved.subject !== address.subject || saved.kind !== address.kind) return undefined;
  if (saved.kind === 'property' && address.kind === 'property') {
    return saved.property === address.property && saved.context === address.context ? visit : undefined;
  }
  return visit;
}

export function takeSubjectChangesReturn(
  subject: string,
  reader: string,
  locale: string,
): SubjectChangesReturn | undefined {
  const visit = currentReturn(reader, locale);
  if (!visit) return undefined;
  clear(visit.key);
  // A revision URL supplies its own selection and must never seed a later list replay.
  return visit.subject === subject && visit.destination === 'list' ? visit : undefined;
}
