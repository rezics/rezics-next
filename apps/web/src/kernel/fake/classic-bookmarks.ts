import * as v from 'valibot';
import {
  passageBookmarkAddress,
  passageBookmarkName,
  samePassageChapter,
  type PassageBookmark,
} from '../../books/reader/passage-bookmarks';
import type { FakeRoute } from '../fake-modules';
import { catalogueStressId } from '../fixtures/book-catalogue-stress';
import accounts from '../recorded/accounts.json';
import { chamberEdition, chamberParagraph } from './book-catalogue-stress';
import { storyAccountId } from './identities';

const samples = [
  { chapter: 1, paragraph: 0, name: '第一回 · 風從庭前過' },
  { chapter: 2, paragraph: 4, name: '母親的舊書' },
  { chapter: 3, paragraph: 0, name: '第三回 · 廊下有人喚她' },
];

function collection(reader: string) {
  let next = 980_800;
  const id = () => catalogueStressId(++next);
  const rows: Promise<PassageBookmark[]> =
    reader === accounts.accounts[0]!.id
      ? Promise.all(
          samples.map(async ({ chapter, paragraph, name }) => ({
            id: id(),
            name,
            address: await chamberParagraph(chapter, paragraph),
          })),
        )
      : Promise.resolve([]);
  return { rows, id };
}

let active: Map<string, ReturnType<typeof collection>> | undefined;

/** The same Reader visit keeps edits across chapter changes and resets on Storybook teardown. */
export function prepareClassicBookmarks() {
  const visit = new Map<string, ReturnType<typeof collection>>();
  active = visit;
  return () => {
    if (active === visit) active = undefined;
  };
}

const save = v.strictObject({ name: passageBookmarkName, address: passageBookmarkAddress });
const remove = v.strictObject({ catalogueId: v.string(), publicationRevisionId: v.string(), id: v.string() });

const passages: NonNullable<FakeRoute['story']> = async ({ request }) => {
  const visit = active;
  if (!visit || request.headers.get('authorization') !== 'Bearer recorded-story-token') return;
  const url = new URL(request.url);
  const reader = storyAccountId();
  const command =
    request.method === 'GET'
      ? undefined
      : v.safeParse(url.pathname.endsWith(':remove') ? remove : save, await request.json());
  if (command && !command.success) return;
  const change = command?.output;
  const edition = change ? ('address' in change ? change.address : change) : Object.fromEntries(url.searchParams);
  if (edition.catalogueId !== chamberEdition.catalogueId || edition.publicationRevisionId !== chamberEdition.revisionId)
    return;
  const saved = visit.get(reader) ?? collection(reader);
  visit.set(reader, saved);
  const rows = await saved.rows;
  if (visit !== active || reader !== storyAccountId()) return;
  if (!change) return { status: 200, state: 'ready', rows };
  if (!request.headers.get('idempotency-key')) return { status: 400, code: 'invalid_request' };
  if ('id' in change) {
    const index = rows.findIndex(({ id }) => id === change.id);
    if (index >= 0) rows.splice(index, 1);
  } else {
    const { address, name } = change;
    const duplicate = rows.some(
      ({ address: other }) =>
        samePassageChapter(other, address) && other.documentPosition.blockId === address.documentPosition.blockId,
    );
    if (!duplicate) {
      if (rows.length >= 32) return { status: 200, state: 'limit' };
      rows.unshift({ id: saved.id(), name, address });
    }
  }
  return { status: 200, state: 'ready' };
};

export const routes: FakeRoute[] = [
  { method: 'GET', path: '/v1/libraryPassageBookmarks', story: passages },
  { method: 'POST', path: '/v1/libraryPassageBookmarks', story: passages },
  { method: 'POST', path: '/v1/libraryPassageBookmarks:remove', story: passages },
];
