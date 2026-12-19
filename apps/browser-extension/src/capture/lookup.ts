const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export interface Candidate {
  id: string;
  label: string;
  details: string;
}
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function label(value: unknown) {
  if (!record(value)) return;
  const preferred = [value.en, ...Object.values(value)].find(
    (text): text is string => typeof text === 'string' && !!text.trim(),
  );
  return preferred?.slice(0, 256);
}

function candidates(value: unknown): Candidate[] {
  if (!record(value) || !Array.isArray(value.subjects) || value.subjects.length > 5 || !record(value.types))
    throw Error('Invalid response.');
  const seen = new Set<string>();
  const types = value.types;
  return value.subjects.map((item: unknown) => {
    if (
      !record(item) ||
      typeof item.id !== 'string' ||
      !uuid.test(item.id) ||
      seen.has(item.id.toLowerCase()) ||
      typeof item.type !== 'string'
    )
      throw Error('Invalid suggestion.');
    seen.add(item.id.toLowerCase());
    const details = [label(types[item.type])];
    if (record(item.facts))
      for (const facts of Object.values(item.facts)) {
        if (!Array.isArray(facts)) continue;
        for (const fact of facts) {
          if (!record(fact)) continue;
          if (fact.kind === 'time' && Number.isInteger(fact.year)) details.push(String(fact.year));
          if (fact.kind === 'item') details.push(label(fact.labels));
          if (fact.kind === 'code' && typeof fact.value === 'string') details.push(fact.value.slice(0, 120));
        }
      }
    return {
      id: item.id.toLowerCase(),
      label: label(item.labels) ?? 'Untitled Subject',
      details: details.filter(Boolean).slice(0, 4).join(' · '),
    };
  });
}

export type DiscussionPage = { entries: { id: string; title: string | null; summary: string }[]; next: string | null };
const threadId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function admitted(page: unknown, subject: string, place: string): page is DiscussionPage {
  if (
    !page ||
    typeof page !== 'object' ||
    !('subject' in page) ||
    page.subject !== subject ||
    !('place' in page) ||
    page.place !== place ||
    !('next' in page) ||
    !(page.next === null || (typeof page.next === 'string' && page.next.length > 0 && page.next.length <= 4096)) ||
    !('entries' in page) ||
    !Array.isArray(page.entries) ||
    page.entries.length > 20
  )
    return false;
  return page.entries.every(
    (x) =>
      x &&
      typeof x.id === 'string' &&
      threadId.test(x.id) &&
      (x.title === null || (typeof x.title === 'string' && x.title.length <= 4096)) &&
      typeof x.summary === 'string' &&
      x.summary.length <= 280,
  );
}

function permission(web: URL) {
  return { origins: [web.protocol + '//' + web.hostname + '/*'] };
}

function readPublic(url: URL, signal: AbortSignal) {
  return fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    credentials: 'omit',
  });
}

export async function search(web: URL, query: string, signal: AbortSignal) {
  const access = permission(web);
  if (!(await chrome.permissions.request(access))) return null;
  signal.throwIfAborted();
  const url = new URL('/api/search/suggestions', web);
  url.search = new URLSearchParams({ locale: 'en', q: query, limit: '5' }).toString();
  const response = await readPublic(url, signal);
  if (!response.ok) throw Error('Lookup unavailable.');
  const result = candidates(await response.json());
  return (await chrome.permissions.contains(access)) ? result : null;
}

export async function listDiscussions(
  web: URL,
  subject: string,
  place: string,
  cursor: string | undefined,
  signal: AbortSignal,
): Promise<DiscussionPage | 'expired'> {
  const access = permission(web);
  if (!(await chrome.permissions.request(access))) throw new Error();
  const url = new URL('/api/connect/discussions', web);
  url.search = new URLSearchParams({ subject, place, ...(cursor ? { cursor } : {}) }).toString();
  const response = await readPublic(url, signal);
  if (response.status === 409) return 'expired';
  if (!response.ok) throw new Error();
  const data: unknown = await response.json();
  if (!admitted(data, subject, place) || !(await chrome.permissions.contains(access))) throw new Error();
  return data;
}
