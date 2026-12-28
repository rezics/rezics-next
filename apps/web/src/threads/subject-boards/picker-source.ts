import { classifySubjectInput } from '../../subject/pasted-reference';
import {
  lookupSubjectCharacters,
  lookupSubjectPreviews,
  previewSubjectsLimit,
  type SubjectPreviewRecord,
} from '../../subject/preview-lookup';

export type ImportSource = { kind: 'collection' | 'links' | 'characters'; input: string; reader: string | null };

function collectionId(input: string) {
  const id = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  if (id.test(input)) return input.toLowerCase();
  const address = new URL(input, location.origin);
  if (![location.origin, 'https://rezics.com'].includes(address.origin)) return null;
  const key = address.pathname.match(/\/collections\/([^/]+)\/?$/)?.[1];
  return key && id.test(key) ? key.toLowerCase() : null;
}

export class SourceChanged extends Error {}

type Window = {
  ids: (string | null)[];
  version: string;
  signature: string;
  next: string | null;
  title?: string;
  partial?: boolean;
};

/** Read one admitted window. Positions include unavailable rows. No notes, ratings or progress leave this read. */
async function readWindow(source: ImportSource, cursor: string | undefined, signal: AbortSignal): Promise<Window> {
  signal.throwIfAborted();
  const { kind, input, reader } = source;
  if (kind === 'collection') {
    const id = collectionId(input);
    if (!reader || !id) throw new Error('Invalid collection');
    const { readCollectionPage } = await import('../../library/collections/collection-queries');
    const { collectionResultMatches } = await import('../../library/collections/reader/collection-load');
    const address = { id, ...(cursor ? { cursor } : {}) };
    const page = await readCollectionPage({ data: { ...address, credentialMode: 'session' }, signal });
    if (!collectionResultMatches(page, address, 'session', reader)) throw new SourceChanged();
    if ('preparing' in page) {
      if (page.cursorRestarted) throw new SourceChanged();
      if (page.preparing || page.unavailable) throw new Error('Collection unavailable');
    } else {
      if (cursor && page.firstPage) throw new SourceChanged();
      if (page.memberState && page.memberState !== 'ready') throw new Error('Collection unavailable');
    }
    return {
      title: page.title,
      ids: page.members.map((item) => item.subject?.id ?? null),
      version: JSON.stringify(['preparing' in page, page.revision, page.title]),
      signature: JSON.stringify(
        page.members.map((item) => ['id' in item ? item.id : null, item.subjectId, item.subject?.id]),
      ),
      next: page.next,
    };
  }
  if (kind === 'characters') {
    const { ids, next, caughtUp } = await lookupSubjectCharacters(input, signal, cursor);
    return { ids, next, partial: !caughtUp, version: kind, signature: JSON.stringify(ids) };
  }
  const links = input.split(/\s+/);
  const start = Number(cursor ?? 0);
  const end = start + previewSubjectsLimit;
  const ids = links.slice(start, end).map((link) => {
    const exact = classifySubjectInput(link, location.origin);
    return exact.kind === 'exact' ? exact.subjectId : null;
  });
  return { ids, next: end < links.length ? String(end) : null, version: kind, signature: '' };
}

type Evidence = Pick<Window, 'version' | 'signature'> & { cursor: string | undefined; page: number };
export type SourceEntry = {
  key: string;
  position: number;
  evidence: Evidence;
  id: string;
  preview: SubjectPreviewRecord;
};

function samePreview(entry: SourceEntry, record: SubjectPreviewRecord | undefined) {
  return (
    record?.id === entry.preview.id &&
    record.title === entry.preview.title &&
    record.typeLabel === entry.preview.typeLabel
  );
}

export async function readSourcePage(
  source: ImportSource,
  cursor: string | undefined,
  page: number,
  selected: SourceEntry[],
  signal: AbortSignal,
) {
  const { ids, signature, version, next, title, partial } = await readWindow(source, cursor, signal);
  const evidence = { cursor, page, version, signature };
  const previews = await lookupSubjectPreviews(ids.filter((id): id is string => !!id), signal);
  for (const entry of selected) {
    if (entry.evidence.version !== version) throw new SourceChanged();
    if (entry.evidence.page !== page) continue;
    if (signature !== entry.evidence.signature || !samePreview(entry, previews.get(entry.id))) throw new SourceChanged();
  }
  const rows = ids.flatMap((id, index) => {
    const preview = id && previews.get(id);
    const position = index + 1;
    return id && preview ? [{ key: page + '.' + position, evidence, position, id, preview }] : [];
  });
  return { rows, cursor, next, title, partial: partial || rows.length < ids.length };
}

/** Reread only the selected windows, once each. Never replace an occurrence by a new match at its old position. */
export async function confirmSource(source: ImportSource, selected: SourceEntry[], signal: AbortSignal) {
  if (source.kind !== 'links') {
    const seen = new Set<number>();
    for (const { evidence } of selected) {
      if (seen.has(evidence.page)) continue;
      const current = await readWindow(source, evidence.cursor, signal);
      if (evidence.version !== current.version || evidence.signature !== current.signature) throw new SourceChanged();
      seen.add(evidence.page);
    }
  }
  const previews = await lookupSubjectPreviews(selected.map((entry) => entry.id), signal);
  if (selected.some((entry) => !samePreview(entry, previews.get(entry.id)))) throw new SourceChanged();
}
