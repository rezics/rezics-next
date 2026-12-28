import type { Companion } from '@rezics/account-sync/companion';
import { pageUrl } from '../agent/page';
import { hasNoteContent, NoteChanged, noteRecord, noteTitleLimit, type ResearchNote } from './note-library';
import type { Reference } from './note-references';
import { layoutLimit } from './pairing';
import type { Item, Site, Workspace } from './store';
import { createWorkspaceTab } from './tabMembership';

type Source = Pick<Site, 'name' | 'url'>;
type Entry = { name: string; sources: Source[]; updated: number };
type Note = Entry & { kind: 'note'; body: string };
type Group = Entry & { kind: 'layout'; split: boolean };
export type SiteSet = Group & { id: string };
export type AccountLibrary = { account: Companion; owner: string; notes: ResearchNote[]; sets: SiteSet[] };

const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/;
const encoder = new TextEncoder();
const maximum = 1024 * 1024;

// Keep the exact destination or leave it local. Never infer a public page from a private URL.
function eligibleAddress(address: string) {
  const url = pageUrl(address);
  if (!url || (url.href !== address && url.origin !== address)) return false;
  const { hostname, pathname } = url;
  if (!/^(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,24}$/.test(hostname)) return false;
  if (
    /(?:^|\.)(?:local|lan|corp|home|internal|localhost|intranet|private|onion|arpa|localdomain|invalid|test|auth|accounts?|login|vault)(?:\.|$)/.test(
      hostname,
    )
  )
    return false;
  if (!/^\/[a-z0-9._\-\/]*$/i.test(pathname) || pathname.includes('//')) return false;
  if (
    /(?:^|[\/._-])(?:oauth2?|auth|callback|signin|login|password|private|invite|token|session|secret|signature|signed|access|share|reset|admin|account|secure|download)(?:[\/._-]|$)/i.test(
      pathname,
    )
  )
    return false;
  return !/[a-z0-9]{24}|[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}/i.test(hostname + pathname);
}

// A guard for recognizable private material in writing, not a substitute for the author's review.
function portableText(value: string) {
  if (
    /\b(?:file|ssh|ftp|sftp|chrome(?:-extension)?|data|javascript):\/|(?:^|[\s("'=])(?:[a-z]:[\\/]|\\\\|~\/|\/(?:home|users|root|var|tmp|etc|mnt|volumes|private|storage|media)\/)/i.test(
      value,
    )
  )
    return false;
  if (
    /\b(?:bearer\s+\S+|(?:password|passwd|token|api[_ -]?key|client[_ -]?secret|authorization)\s*[:=]|BEGIN [A-Z ]*PRIVATE KEY)/i.test(
      value,
    )
  )
    return false;
  for (const match of value.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
    if (match[0].length > 2048 || !eligibleAddress(match[0].replace(/[),.;!\]]+$/, ''))) return false;
  }
  return true;
}

function safeLabel(text: string, limit: number) {
  return (
    typeof text === 'string' &&
    text.length <= limit &&
    text.trim() === text &&
    !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(text) &&
    portableText(text)
  );
}

// Project only the user-reviewed name and address. No local item IDs, folders or grants.
function source({ name, url }: Source): Source {
  return { name, url };
}

export function portableSite(item?: Item): item is Site {
  return item?.kind === 'site' && !!item.name && safeLabel(item.name, 120) && eligibleAddress(item.url);
}

function record(value: string): Note | Group | undefined {
  if (value.length > maximum || encoder.encode(value).length > maximum) return;
  let entry;
  try {
    entry = JSON.parse(value);
  } catch {
    return;
  }
  if (
    !entry ||
    !Array.isArray(entry.sources) ||
    entry.sources.length > layoutLimit ||
    !Number.isSafeInteger(entry.updated) ||
    entry.updated < 1 ||
    entry.updated > 8640000000000000
  )
    return;
  const { name, body, split, updated, kind } = entry;
  if (entry.sources.some((s: unknown) => !s || typeof s !== 'object')) return;
  const sources: Source[] = entry.sources.map(source);
  if (
    sources.some((s) => !s.name || !safeLabel(s.name, 120) || !eligibleAddress(s.url)) ||
    new Set(sources.map((s) => JSON.stringify(s))).size !== sources.length
  )
    return;
  if (kind === 'layout' && typeof split === 'boolean' && name && safeLabel(name, 60) && sources.length >= 2) {
    const group: Group = { kind, name, sources, split, updated };
    if (JSON.stringify(group) === value) return group;
  }
  if (
    kind === 'note' &&
    safeLabel(name, noteTitleLimit) &&
    typeof body === 'string' &&
    hasNoteContent({ name, body }) &&
    portableText(body)
  ) {
    const note: Note = { kind, name, body, sources, updated };
    if (JSON.stringify(note) === value) return note;
  }
}

export function validRecord(id: string, value: string) {
  return uuid.test(id) && !!record(value);
}

export function describeRecord(id: string, value: string, other?: string | null) {
  const current = uuid.test(id) ? record(value) : undefined;
  if (!current) return 'Unavailable Browser record';
  const head = current.kind === 'note' ? 'Note' : 'Site set';
  const details = current.kind === 'note' ? current.body : current.split ? 'Split the first two tabs' : 'Separate tabs';
  const sites = current.sources.map((s, i) => i + 1 + '. ' + s.name + ' · ' + s.url);
  const lines = [head + ' · ' + (current.name || 'Untitled'), new Date(current.updated).toLocaleString()];
  if (current.kind === 'note' && current.body.length > 160 && other) {
    const prior = record(other);
    if (prior?.kind === 'note' && prior.body !== current.body) {
      let index = 0;
      while (index < current.body.length && current.body[index] === prior.body[index]) index++;
      lines.push(
        'Text differs on line ' +
          current.body.slice(0, index).split('\n').length +
          ' · ' +
          current.body.slice(Math.max(0, index - 32), index + 80) +
          (index === current.body.length ? ' [end]' : ''),
        'Full note',
      );
    }
  }
  return [...lines, details, ...sites].join('\n');
}

export function readAccount(items: ReadonlyMap<string, string>) {
  const notes: ResearchNote[] = [];
  const sets: SiteSet[] = [];
  for (const [id, value] of items) {
    const entry = record(value);
    if (entry?.kind === 'note') {
      const { name, body, updated, sources } = entry;
      notes.push({ id, name, body, references: sources.map((s) => JSON.stringify(s)), updated });
    } else if (entry) sets.push({ ...entry, id });
  }
  return { notes, sets: sets.sort((a, b) => b.updated - a.updated) };
}

export function accountReferences(attached: string[], space?: Workspace) {
  const links = new Map<string, Reference>();
  function include(id: string, { name, url }: Source) {
    links.set(id, { id, name, detail: url, item: { kind: 'site', id, name, url } });
  }
  for (const id of attached) include(id, JSON.parse(id));
  for (const item of space?.items ?? []) if (portableSite(item)) include(JSON.stringify(source(item)), item);
  return links;
}

export function accountNote({ name, body, references, updated }: ResearchNote) {
  return JSON.stringify({ kind: 'note', name, body, sources: references.map((id) => JSON.parse(id)), updated });
}

export function accountSet({ name, sources, split, updated }: Group) {
  return JSON.stringify({ kind: 'layout', name, sources: sources.map(source), split, updated });
}

export async function commitAccount(account: Companion, id: string, previous: string | null, next: string | null) {
  if (next && encoder.encode(next).length > maximum) throw new Error('Keep each note with its references under 1 MiB.');
  if (next && !validRecord(id, next))
    throw new Error(
      'Check for private paths, credentials or restricted addresses. Remove sensitive details before saving.',
    );
  if (!account.owner || !account.ready || !(await account.save(id, previous, next))) {
    throw new NoteChanged(
      'Could not save to this account. Check the latest version and account status, then try again.',
    );
  }
}

export async function saveAccountNote(
  account: Companion,
  draft: Pick<ResearchNote, 'name' | 'body' | 'references'>,
  original?: ResearchNote,
) {
  const note = noteRecord({ name: draft.name.trim(), body: draft.body }, Date.now(), original);
  if (draft.references.length > layoutLimit)
    throw new Error('Keep up to ' + layoutLimit + ' public references per account note.');
  note.references = draft.references;
  await commitAccount(account, note.id, original ? accountNote(original) : null, accountNote(note));
  return note.id;
}

export function openAccountNote(spaceId: string, id: string) {
  return createWorkspaceTab(spaceId, { url: chrome.runtime.getURL('index.html#research=' + id) });
}

export function openAccountSource(spaceId: string, link: Reference) {
  if (!portableSite(link.item)) throw new Error('This source is no longer available.');
  return createWorkspaceTab(spaceId, { url: link.item.url });
}
