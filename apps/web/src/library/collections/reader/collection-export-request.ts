import { isCatalogueTarget, isCollectionTargetFamily, type CollectionTarget } from '@rezics/operations/resource';
import { memberHref, memberLabel, memberTarget } from '../collection-resource';
import type { FilterDocument } from '@rezics/filter';
import { collectionRenderPolicy, type CollectionPageResult, type CollectionReadProvenance } from './collection-load';
import type { CollectionPublicContext } from './collection-public-document';
import { LIBRARY_PAGE_LIMIT } from '../../read-query';
import { validatePublicOrigin } from '../../../shell/origin';
export type ExportPopulation = readonly Readonly<{ id: string; target: CollectionTarget; note: string | null }>[];
export type CollectionExportCapture = Readonly<{
  id: string;
  revision: number;
  provenance: CollectionReadProvenance;
  filter?: FilterDocument;
  dynamic: boolean;
  population: ExportPopulation;
}>;
export type CollectionExportFile = { filename: string; mediaType: string; text: string };
export type CollectionExportFormat = 'item-list' | 'markdown';
export type CollectionExportResult =
  | { state: 'complete'; file: CollectionExportFile }
  | { state: 'unavailable' | 'changed' | 'preparation-required' | 'cancelled' };
export type CollectionExportRead = (capture: CollectionExportCapture) => Promise<CollectionPageResult>;

/** Revision zero belongs to a native logical identity, never a curated revision or anonymous claim. */
function validExportRevision(
  capture: Pick<CollectionExportCapture, 'id' | 'revision' | 'provenance' | 'dynamic'>,
): boolean {
  if (!Number.isSafeInteger(capture.revision) || capture.revision < 0) return false;
  if (capture.revision > 0) return true;
  const identity = capture.provenance?.logicalBuiltin;
  if (
    !capture.dynamic ||
    capture.provenance?.mode !== 'session' ||
    !identity ||
    identity.id !== capture.id ||
    typeof identity.curatorAccountId !== 'string' ||
    !identity.curatorAccountId ||
    capture.provenance.viewerId !== identity.curatorAccountId ||
    !identity.builtin
  )
    return false;
  const key = identity.builtin;
  if (key.kind === 'everything' || key.kind === 'liked') return true;
  return (
    key.kind === 'state' &&
    [key.profileId, key.stateSetId, key.stateId].every(
      (id) => typeof id === 'string' && /^[a-z][a-z0-9_.-]{0,63}(?![\s\S])/.test(id),
    )
  );
}

// The immediate export still requires a complete first page.
export function captureCollectionExport(page: CollectionPageResult): CollectionExportCapture | null {
  if (page.cursor || page.next !== null) return null;
  return captureCollectionWindow(page);
}

/** An owner export may prepare several of these windows, never deliver one as a whole list. */
export function captureCollectionWindow(page: CollectionPageResult): CollectionExportCapture | null {
  const dynamic = 'preparing' in page;
  if (
    !page.provenance ||
    !validExportRevision({ id: page.id, revision: page.revision!, provenance: page.provenance, dynamic }) ||
    (page.revision === 0 && (!dynamic || page.builtinKind !== page.provenance.logicalBuiltin?.builtin.kind)) ||
    page.members.length > LIBRARY_PAGE_LIMIT ||
    page.filterStatus ||
    page.filterIgnored?.length ||
    (page.filterActive && !page.filter) ||
    (dynamic ? page.preparing || page.unavailable : page.memberState !== 'ready' || !page.firstPage) ||
    (!dynamic && page.filter !== undefined)
  )
    return null;
  const population: ExportPopulation[number][] = [];
  for (const member of page.members) {
    const target = memberTarget(member);
    const id = dynamic ? member.subject?.id : 'id' in member ? member.id : null;
    if (!target?.id || !id || population.some((entry) => entry.id === id)) return null;
    population.push({ id, target, note: !dynamic && 'note' in member ? member.note : null });
  }
  // A detached copy keeps retry bound to the admitted request, even if a caller mutates its page.
  return structuredClone({
    id: page.id,
    revision: page.revision!,
    provenance: page.provenance,
    ...(page.filter ? { filter: page.filter } : {}),
    dynamic,
    population,
  });
}

/** Treat all browser inputs as claims; only matching current native reads can authorize delivery. */
export function validateCollectionExportCapture(value: unknown): CollectionExportCapture {
  const capture = value as CollectionExportCapture | null;
  if (
    !capture ||
    typeof capture !== 'object' ||
    typeof capture.id !== 'string' ||
    !capture.id ||
    capture.id.length > 128 ||
    !validExportRevision(capture) ||
    typeof capture.dynamic !== 'boolean' ||
    !capture.provenance ||
    !['anonymous', 'session'].includes(capture.provenance.mode) ||
    (capture.provenance.mode === 'anonymous'
      ? capture.provenance.viewerId !== null
      : typeof capture.provenance.viewerId !== 'string' || !capture.provenance.viewerId) ||
    typeof capture.provenance.request !== 'string' ||
    !Array.isArray(capture.population) ||
    capture.population.length > LIBRARY_PAGE_LIMIT ||
    capture.population.some(
      (entry) =>
        !entry ||
        typeof entry.id !== 'string' ||
        !entry.id ||
        !isCollectionTargetFamily(entry.target?.family) ||
        typeof entry.target.id !== 'string' ||
        !entry.target.id ||
        (entry.note !== null && typeof entry.note !== 'string'),
    ) ||
    new Set(capture.population.map((entry) => entry.id)).size !== capture.population.length ||
    (capture.dynamic &&
      capture.population.some(
        (entry) => !isCatalogueTarget(entry.target) || entry.id !== entry.target.id || entry.note !== null,
      )) ||
    (!capture.dynamic && capture.filter !== undefined)
  )
    throw new Error('Invalid Collection export capture');
  return structuredClone(capture);
}

function matches(capture: CollectionExportCapture, page: CollectionPageResult): boolean {
  const current = captureCollectionExport(page);
  return current !== null && JSON.stringify(current) === JSON.stringify(capture);
}

function markdownLinkLabel(title: string): string {
  // Keep each occurrence on its own checklist line and every punctuation mark literal.
  return title.replace(/\r\n|[\r\n\u2028\u2029]/gu, ' ').replace(/[!-\/:-@\[-`{-~]/g, '\\$&');
}

/** Two bounded native FULL reads: admission and terminal disclosure. No stored allow or partial file. */
export async function finishCollectionExport(
  capture: CollectionExportCapture,
  context: CollectionPublicContext,
  read: CollectionExportRead,
  format: CollectionExportFormat = 'item-list',
): Promise<CollectionExportResult> {
  const markdown = format === 'markdown';
  const anonymous = capture.provenance.mode === 'anonymous' && capture.provenance.viewerId === null;
  if (markdown && !anonymous) return { state: 'unavailable' };

  try {
    const admitted = await read(capture);
    if (!matches(capture, admitted)) return { state: 'changed' };
    if (anonymous && !collectionRenderPolicy(admitted).completeItemList) return { state: 'unavailable' };
    const terminal = await read(capture);
    if (!matches(capture, terminal)) return { state: 'changed' };
    const publicItemList = collectionRenderPolicy(terminal).completeItemList;
    if (anonymous && !publicItemList) return { state: 'unavailable' };
    const origin = validatePublicOrigin(context.origin);
    const filename = `collection-${capture.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80)}`;
    const links = terminal.members.map((member) => {
      const subject = member.subject;
      const title = memberLabel(member, context.locale)?.text;
      const edition = subject && (subject.type === 'bf:Instance' || subject.types.includes('bf:Instance'));
      // The ID-only route resolves the current Overview in the saved locale.
      const href =
        publicItemList && edition
          ? `/${encodeURIComponent(context.locale)}/subjects/${encodeURIComponent(subject.id)}`
          : memberHref(member, context.locale, true);
      if (!href || title === undefined) throw new Error('Missing Collection member');
      return { title, url: new URL(href, origin).href };
    });
    if (markdown)
      return {
        state: 'complete',
        file: {
          filename: `${filename}.md`,
          mediaType: 'text/markdown',
          text: links.map(({ title, url }) => `- [ ] [${markdownLinkLabel(title)}](<${url}>)`).join('\n'),
        },
      };

    const items = terminal.members.map((member, index) => ({
      '@type': 'ListItem',
      ...(!capture.dynamic ? { identifier: capture.population[index]!.id } : {}),
      position: index + 1,
      ...(!capture.dynamic && 'note' in member && member.note !== null ? { description: member.note } : {}),
      ...(anonymous ? { name: links[index]!.title } : {}),
      url: links[index]!.url,
    }));
    return {
      state: 'complete',
      file: {
        filename: `${filename}.jsonld`,
        mediaType: 'application/ld+json',
        text: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          numberOfItems: items.length,
          itemListOrder: 'https://schema.org/ItemListOrderAscending',
          itemListElement: items,
        }).replaceAll('<', '\\u003c'),
      },
    };
  } catch {
    return { state: 'unavailable' };
  }
}

/** Cancel retires one delivery; retry reuses the same detached capture and never recaptures the view. */
export class CollectionExportAttempt {
  private generation = 0;
  private readonly capture: CollectionExportCapture;
  constructor(capture: CollectionExportCapture) {
    this.capture = structuredClone(capture);
  }
  cancel() {
    this.generation++;
  }
  async run(
    request: (capture: CollectionExportCapture) => Promise<CollectionExportResult>,
  ): Promise<CollectionExportResult> {
    const generation = ++this.generation;
    let result: CollectionExportResult;
    try {
      result = await request(structuredClone(this.capture));
    } catch {
      result = { state: 'unavailable' };
    }
    return generation === this.generation ? result : { state: 'cancelled' };
  }
}
