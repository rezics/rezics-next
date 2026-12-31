import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import {
  checkAddress,
  checkSource,
  hostedBlockId,
  hostedId,
  hostedSource,
  readHostedChapter,
  sameSource,
  textPosition,
} from './hosted-chapters.ts';
import { reviewed } from './library-entry-record.ts';
import { checkPage, confirmed, invalid, page, requireOperations, uncertain, unexpected } from './library-requests.ts';
import { AgentError, closed, command, result, tool, type AgentContext } from './runtime.ts';
import { requireReview, reviewSha256 } from './subject-review.ts';

const directory = 'passage_bookmarks.directory';
const list = 'passage_bookmarks.list';
const save = 'passage_bookmarks.save';
const body = 'hosted_catalogue.occurrence_body';
const edition = t.Object({ catalogueId: hostedId, publicationRevisionId: hostedId }, closed);
const name = t.String({ minLength: 1, maxLength: 96 });
const passage = t.Object({ name, source: hostedSource, blockId: hostedBlockId }, closed);
const bookmark = { ...edition.properties, id: hostedId };
const position = t.Object({ ...textPosition.properties, bookmarkId: hostedId, blockId: hostedBlockId }, closed);
type Edition = Static<typeof edition>;

function sameEdition(a: Edition, b: Edition) {
  return a.catalogueId === b.catalogueId && a.publicationRevisionId === b.publicationRevisionId;
}

function validName(value: string) {
  return (
    Value.Check(name, value) &&
    value.length <= 96 &&
    value.trim() === value &&
    value.isWellFormed() &&
    !/\p{Cc}/u.test(value)
  );
}

// The private name can remain visible after chapter access ends. Keep positions out of both lists.
function labels(rows: readonly { id: string; name: string }[]) {
  if (!Array.isArray(rows) || rows.length > 32) unexpected();
  const seen = new Set<string>();
  return rows.map(({ id, name }) => {
    if (!Value.Check(hostedId, id) || !validName(name) || seen.has(id)) unexpected();
    seen.add(id);
    return { id, name };
  });
}

function addressOf({ source, blockId, name }: Static<typeof passage>) {
  const address = { ...source, documentPosition: { blockId, offset: 0 as const } };
  if (!validName(name) || !checkAddress(address))
    invalid('Review a trimmed bookmark name and one exact released block.');
  return address;
}

export function bookmarkTools(context: AgentContext) {
  const endpoint = () => context.kernel().libraryPassageBookmarks;

  async function bookmarks({ catalogueId, publicationRevisionId }: Edition) {
    const query = { catalogueId, publicationRevisionId };
    const data = result(await endpoint().get({ query }));
    if (data.state !== 'ready') unexpected();
    const names = labels(data.rows);
    for (const { address } of data.rows) {
      if (!checkAddress(address) || address.documentPosition?.offset !== 0 || !sameEdition(address, query))
        unexpected();
    }
    return { names, rows: data.rows };
  }

  async function current(review: Static<typeof passage>) {
    const { rows } = await bookmarks(review.source);
    const matches = rows.filter(
      (row) => sameSource(review.source, row.address) && row.address.documentPosition.blockId === review.blockId,
    );
    if (matches.length > 1) unexpected();
    const selected = matches[0];
    return {
      full: rows.length === 32,
      selected: selected && { id: selected.id, nameMatches: selected.name === review.name },
    };
  }

  return [
    tool(
      'library_hosted_bookmarks',
      'List private passage names and IDs without chapter text or block positions. Supply edition with catalogueId and publicationRevisionId for one exact release. Only when asked to browse set directory to true and follow next as cursor. The live directory can change between pages.',
      t.Object({ edition: t.Optional(edition), directory: t.Optional(t.Literal(true)), cursor: page.cursor }, closed),
      async ({ edition: chosen, directory: browse, cursor }) => {
        if (chosen) {
          if (browse || cursor) invalid('Choose one edition or browse the directory.');
          requireOperations(context, list);
          return { items: [{ ...chosen, rows: (await bookmarks(chosen)).names }], next: null };
        }
        if (!browse) invalid('Specify the edition or explicitly request the private directory.');
        requireOperations(context, directory);
        const query = cursor ? { cursor } : {};
        const data = result(await endpoint().directory.get({ query }));
        checkPage(data.items, data.nextCursor, { ...query, limit: 4 });
        const seen = new Set<string>();
        const items = data.items.map(({ catalogueId, publicationRevisionId, rows }) => {
          const release = { catalogueId, publicationRevisionId };
          const key = catalogueId + '/' + publicationRevisionId;
          if (!Value.Check(edition, release) || seen.has(key) || !rows.length) unexpected();
          seen.add(key);
          return { ...release, rows: labels(rows) };
        });
        return { items, next: data.nextCursor };
      },
      { access: 'private', operations: [directory, list], anyOf: [directory, list] },
    ),
    tool(
      'library_hosted_bookmark_open',
      'Read a bounded window from a reviewed bookmark ID in its exact publication. Each window rechecks the owner record and the published body. Pass next as position with the same IDs. Opening it leaves history, progress and the checkpoint unchanged.',
      t.Object({ ...bookmark, position: t.Optional(position) }, closed),
      async ({ id, position: start, ...release }) => {
        if (start && (start.bookmarkId !== id || !sameEdition(start.source, release) || !checkSource(start.source)))
          invalid('Use the position from this bookmark and edition.');
        const row = (await bookmarks(release)).rows.find((item) => item.id === id);
        const selection = { ...release, id };
        if (!row) return { ...selection, state: 'missing', next: null };
        const { documentPosition, ...source } = row.address;
        if (start && (start.blockId !== documentPosition.blockId || !sameSource(source, start.source)))
          return { ...selection, state: 'changed', next: null };
        const window = await readHostedChapter(context, source, documentPosition, start);
        if (window.availability !== 'available') return { ...selection, state: 'withheld', next: null };
        // Bookmarks bind the language choice itself, including an untagged canonical body.
        if ((source.bodyLanguage ?? null) !== window.selectedLanguage) unexpected();
        if (window.restoration === 'block_unavailable') return { ...selection, state: 'block_unavailable', next: null };
        return {
          ...selection,
          state: 'ready',
          name: row.name,
          ...window,
          documentPosition,
          next: window.next && { ...window.next, bookmarkId: id, blockId: documentPosition.blockId },
        };
      },
      { access: 'private', operations: [list, body] },
    ),
    tool(
      'library_hosted_bookmark_preview',
      'Review one private bookmark without saving. Choose a visible blockId from the exact source and a name. Check admission, duplicates and release capacity. Reuse an existing bookmark without renaming it.',
      passage,
      async (review) => {
        const { documentPosition } = addressOf(review);
        const window = await readHostedChapter(context, review.source, documentPosition);
        if (window.availability !== 'available') return { state: 'withheld', command: null };
        if ((review.source.bodyLanguage ?? null) !== window.selectedLanguage) unexpected();
        if (window.restoration === 'block_unavailable' || window.blocks[0]?.blockId !== review.blockId)
          return { state: 'block_unavailable', command: null };
        const { selected, full } = await current(review);
        if (selected) return { state: 'already_saved', current: selected, command: null };
        if (full) return { state: 'limit', command: null };
        if (!context.canUseAction(save, 'progress_session:update'))
          return { state: 'blocked', reason: 'not_authorized', command: null };
        return {
          state: 'review',
          enabledInHost: context.toolsFor(save).includes('library_hosted_bookmark_save'),
          command: reviewed(context, save, review),
        };
      },
      { access: 'private', operations: [list, body] },
    ),
    tool(
      'library_hosted_bookmark_save',
      'After approval pass the exact library_hosted_bookmark_preview command and confirmed true. Saves the private block start only. A duplicate keeps its existing name. A ready receipt cannot prove creation. A full edition returns limit without evicting anything. Never move progress or a checkpoint.',
      t.Object({ ...confirmed, review: passage, reviewSha256 }, closed),
      async ({ review, key, reviewSha256: digest }) => {
        requireReview(context, save, { key, review }, digest);
        const address = addressOf(review);
        // The native command checks admission and the block. Do not require a fresh chapter read
        // before replaying an original receipt after the reader loses access to that publication.
        const receipt = result(await endpoint().post({ name: review.name, address }, command(key)));
        if (receipt.state === 'limit') return { receipt: { state: 'limit' }, next: 'stop' };
        if (receipt.state !== 'ready') uncertain();
        const accepted = { receipt: { state: 'ready' } };
        try {
          const { selected } = await current(review);
          return selected
            ? { ...accepted, verification: 'present', current: selected }
            : { ...accepted, verification: 'missing', current: null };
        } catch (error) {
          const failure = error instanceof AgentError ? error.toJSON() : undefined;
          return {
            ...accepted,
            verification: 'unavailable',
            recovery: {
              code: failure?.code ?? 'readback_failed',
              next: 'read_state',
              message:
                'Review this edition again without resubmitting. The receipt alone does not establish a current bookmark.',
              ...(failure?.retryAfterSeconds && { retryAfterSeconds: failure.retryAfterSeconds }),
            },
          };
        }
      },
      { access: 'draft', operations: [save, list] },
    ),
  ];
}
