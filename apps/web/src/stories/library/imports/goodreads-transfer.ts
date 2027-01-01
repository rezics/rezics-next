import type { GoodreadsRow } from '../../../library/personal-goodreads-import/native';
import type { GoodreadsPort } from '../../../library/personal-goodreads-import/port';
import { GOODREADS_PAGE_SIZE } from '../../../library/personal-goodreads-import/limits';

const subjects = ['Marshes', 'Bridges', 'Islands', 'Rivers', 'Lighthouses', 'Birds', 'Coasts', 'Mountains', 'Gardens'];
const places = ['South Bay', 'Loch Vale', 'Lake Ebb', 'East Haven', 'Old Harbour', 'Bell Sound'];
const authors = ['Rosa Lee', 'Jules Kim', 'Dara Levin'];
const states = [
  { id: 'planned', label: 'To read' },
  { id: 'reading', label: 'Reading' },
  { id: 'completed', label: 'Read' },
];
const atlas = 'The Atlas of Quiet Harbours';
const print = '0192f3a0-6c1e-7b2a-9d4e-00000000aaaa';
const reprint = '0192f3a0-6c1e-7b2a-a314-00000000aaaa';

function source(ordinal: number) {
  const subject = subjects[ordinal % subjects.length];
  const place = places[Math.floor(ordinal / subjects.length) % places.length];
  const author = authors[Math.floor(ordinal / (subjects.length * places.length)) % authors.length]!;
  const title = `${subject} of ${place}, a field guide`;
  const shelf = ['read', 'to-read', 'currently-reading'][ordinal % 3]!;
  switch (ordinal) {
    case 0:
      return [atlas, 'Nao Mizuno', '0306406152', '9780306406157', 'read'];
    case 1:
      return ['A Garden for the Rain', 'Leila Haddad', '', '', 'to-read'];
    case 2:
      return ['A River Before Dawn', author, '', '9780374602642', shelf];
    case 8:
      return [atlas, 'Leila Haddad', '080442957X', '9780374602642', 'to-read'];
    case 9:
      return [atlas, 'Nao Mizuno', '', '', 'currently-reading'];
    case 160:
      return [atlas, 'Nao Mizuno', '', '', 'read'];
    case 161:
      return ['A Different Map', 'Rosa Lee', '', '978-0-306-40615-7', 'to-read'];
    case 162:
      return ['The Last Crossing', 'Dara Levin', '', '', 'read'];
    default:
      return [title, author, '', '', shelf];
  }
}

const rows = Array.from({ length: 163 }, (_, ordinal) => source(ordinal));
function csv(data: string[][], memberships?: string[]) {
  return [
    'Title,Author,ISBN,ISBN13,Exclusive Shelf,My Review' + (memberships ? ',Bookshelves' : ''),
    ...data.map((fields, index) =>
      [...fields, 'Private note\nnot imported', ...(memberships ? [memberships[index]!] : [])]
        .map((field) => '"' + field.replaceAll('"', '""') + '"')
        .join(','),
    ),
  ].join('\r\n');
}
export const transferCsv = csv(rows);
const small = rows.slice(0, 9);
// Same title as row one, different author. Keep row three's unmatched ISBN unique.
small[8] = [atlas, 'Leila Haddad', '', '', 'to-read'];
export const shelfCsv = csv(small, [
  'read, book club, coast',
  'to-read,  book club , book club, Loaned',
  'book club',
  'read',
  'book club, Loaned',
  '',
  'Book Club',
  'coast',
  'to-read, book club',
]);
export const changedShelves = shelfCsv.replace('to-read,  book club , book club, Loaned', 'to-read, Loaned');
// Move the tied printings to page twenty. Keep catalogue IDs stable across sorting.
const order = rows.map((_, index) => index);
[order[0], order[159]] = [159, 0];
[order[3], order[8]] = [8, 3];
const revised = order.map((index) => rows[index]!);
revised[4] = [...revised[4]!];
revised[4]![1] = 'Rosa Lee and Jules Kim';
revised[6] = revised[5]!;
export const revisedCsv = csv(revised);

export function transferFixture(interrupt: boolean, shelves = false): GoodreadsPort {
  const entries = new Map<string, string>();
  const population = shelves ? small : rows;
  type Choice = { ordinal: number; targetId: string; state: string };
  const choices = new Map<string, Choice>();
  let lostPage = interrupt;
  let lostReply = interrupt;
  let retry: Parameters<GoodreadsPort['apply']>[0] | null = null;
  let corrected = false;
  function previewRow(ordinal: number): GoodreadsRow {
    const original = corrected ? order[ordinal]! : ordinal;
    const [title, author, isbn, isbn13, shelf] = (corrected ? revised : population)[ordinal]!;
    const duplicateOf =
      ordinal === 160 ? 9 : ordinal === 161 ? (corrected ? 159 : 0) : corrected && ordinal === 6 ? 5 : null;
    const id = '0192f3a0-6c1e-7b2a-9d4e-' + String(original).padStart(12, '0');
    const ids =
      duplicateOf !== null || ordinal === 2
        ? []
        : original === 0 || original === 9
          ? corrected
            ? [reprint, print]
            : [print, reprint]
          : [id];
    const candidates = ids.map((target) => ({
      id: target,
      label: title!,
      states,
      existingState:
        ordinal === 1 || (shelves && ordinal >= 3) || (corrected && original === 3)
          ? 'reading'
          : (entries.get(target) ?? null),
    }));
    return {
      ordinal,
      title: title!,
      author: author!,
      isbn: isbn || null,
      isbn13: isbn13 || null,
      exclusiveShelf: shelf!,
      basis: duplicateOf !== null ? 'duplicate' : original === 0 ? 'isbn' : 'title',
      duplicateOf,
      candidates,
      rowToken: ids.length ? (corrected ? 'revised-' : '') + ordinal : null,
      match:
        duplicateOf !== null
          ? 'duplicate'
          : ordinal === 2
            ? 'unmatched'
            : ordinal === 10
              ? 'incomplete'
              : ids.length === 1
                ? 'exact'
                : 'multiple',
    };
  }
  return {
    status: async ({ targetId }) => ({ kind: 'ok', value: { targetId, state: entries.get(targetId) ?? null } }),
    async preview({ csv, after = -1 }) {
      if (csv.trim() === 'Title') return { kind: 'ok', value: { after, next: null, total: 0, rows: [] } };
      if (shelves ? csv !== shelfCsv && csv !== changedShelves : csv !== transferCsv && csv !== revisedCsv)
        return { kind: 'refused', status: 422 };
      if (corrected !== (csv === revisedCsv)) {
        corrected = !corrected;
        choices.clear();
      }
      if (after === 7 && lostPage) {
        lostPage = false;
        return { kind: 'uncertain' };
      }
      const start = after + 1;
      const end = Math.min(start + GOODREADS_PAGE_SIZE, population.length);
      return {
        kind: 'ok',
        value: {
          after,
          next: end < population.length ? end - 1 : null,
          total: population.length,
          rows: population.slice(start, end).map((_, index) => previewRow(start + index)),
        },
      };
    },
    async review({ rowToken, targetId, state }) {
      const ordinal = Number(corrected ? rowToken.replace(/^revised-/u, '') : rowToken);
      if (!Number.isInteger(ordinal) || previewRow(ordinal).rowToken !== rowToken)
        return { kind: 'refused', status: 409 };
      const candidate = previewRow(ordinal).candidates.find((item) => item.id === targetId);
      if (!candidate || candidate.existingState !== null || !candidate.states.some((item) => item.id === state))
        return { kind: 'refused', status: 409 };
      const reviewToken = rowToken + '-' + choices.size;
      choices.set(reviewToken, { ordinal, targetId, state });
      return { kind: 'ok', value: { ordinal, targetId, state, reviewToken } };
    },
    async apply(body) {
      if (retry && body !== retry) throw new Error('Expected the original batch');
      const results = body.rows.map(({ reviewToken }) => {
        const item = choices.get(reviewToken);
        if (!item) throw new Error('Missing choice');
        const outcome = !retry && entries.has(item.targetId) ? ('stale' as const) : ('applied' as const);
        if (!retry && outcome === 'applied') entries.set(item.targetId, item.state);
        return { ...item, outcome };
      });
      if (lostReply) {
        lostReply = false;
        retry = body;
        return { kind: 'uncertain' };
      }
      retry = null;
      return { kind: 'ok', value: { rows: results } };
    },
  };
}
