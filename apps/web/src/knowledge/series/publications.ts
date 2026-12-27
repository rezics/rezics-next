import { documentTextOutsideSpoilers } from '@rezics/document';
import { passageLabel } from '../../passage-label';
import { comparePublicText } from '../public-comparison';
import { knowledgePublicDisclosure, sameKnowledgeRequest, type KnowledgeReadRequest } from '../public-read';
import { checkSource, exactSource, type Source } from '../research/evidence';

type Selection = { request: KnowledgeReadRequest; expected?: string };
export type Entry = Selection & { original?: Selection };
export type Note = Entry & {
  summary?: { title: string; publishedAt: string; excerpt: string };
  failure?: 'missing' | 'interrupted';
};

// Keep only the addresses needed for another anonymous read, including undo.
export function selection({ request, expected }: Selection): Selection {
  return expected ? { request, expected } : { request };
}

export function address(entry: Entry): Entry {
  return entry.original ? { ...selection(entry), original: entry.original } : selection(entry);
}

async function inspect(entry: Entry): Promise<Source> {
  const source = await checkSource({ request: entry.request, comment: '' });
  if (source.document && entry.expected && source.document.publicationId !== entry.expected)
    return { request: entry.request, comment: '', failure: 'missing' };
  return source;
}

function summarize(entry: Entry, { document, failure }: Source): Note {
  if (!document) return { ...address(entry), failure: failure ?? 'interrupted' };
  // A passage must resolve before we can select its whole publication.
  return {
    ...address(entry),
    request: exactSource(document, entry.request.locale),
    summary: {
      title: document.title,
      publishedAt: document.publishedAt,
      excerpt: passageLabel(documentTextOutsideSpoilers(document.body)[0]?.trim() ?? ''),
    },
  };
}

export async function readNote(entry: Entry) {
  return summarize(entry, await inspect(entry));
}

function disclosure({ document, failure }: Source) {
  return document
    ? [knowledgePublicDisclosure(document), document.title, document.publishedAt, document.licence, document.language]
    : failure;
}

export async function inspectPair(entry: Entry, proposal: KnowledgeReadRequest, active: () => boolean) {
  let left = await inspect(entry);
  if (!active()) return;
  const right = await inspect({ request: proposal });
  if (!active()) return;
  // A later denial of the live document retires an earlier reading of it in this pair.
  if (proposal.documentId === entry.request.documentId && !proposal.revisionId && right.failure === 'missing')
    left = { request: entry.request, comment: '', failure: 'missing' };
  const selected = summarize(entry, left);
  const candidate = summarize({ request: proposal }, right);
  const same = !!left.document && !!right.document && sameKnowledgeRequest(selected.request, candidate.request);
  const comparable = left.document && right.document && left.document.documentId === right.document.documentId;
  return {
    selected: same ? candidate : selected,
    candidate,
    same,
    // Compare public projections only. A closed citation supplies no text, even if the revision reappears.
    changes: comparable && !same ? comparePublicText(left.document!, right.document!, undefined).changes : null,
    identity: JSON.stringify([disclosure(left), disclosure(right)]),
  };
}

export type PublicationPair = NonNullable<Awaited<ReturnType<typeof inspectPair>>>;
