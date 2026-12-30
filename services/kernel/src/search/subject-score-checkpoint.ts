import { requireValue } from './public-filter-codec.ts';
import { compareTuple, validateSearchAfter } from './query-payload.ts';

const digest = /^[0-9a-f]{64}$/;
type Frontier = readonly (string | number | null)[];

// Prefix the ordered position with its exact cumulative input ordinal. Lucene
// positions use absolute doc IDs. Neither depends on the number of survivors.
function position(checkpoint: Frontier) {
  const [doc, version, name, id, primaries] = checkpoint;
  requireValue(
    typeof doc === 'number' &&
      Number.isInteger(doc) &&
      doc >= -1 &&
      doc < 2 ** 31 &&
      typeof version === 'number' &&
      Number.isSafeInteger(version) &&
      version > 0 &&
      version <= doc + 2,
  );
  if (checkpoint.length === 2) return String(doc);
  requireValue(
    checkpoint.length === 5 &&
      (typeof name === 'string' || name === null) &&
      typeof primaries === 'number' &&
      Number.isSafeInteger(primaries) &&
      primaries > 0,
  );
  if (doc === -1) requireValue(name === null && id === null);
  else validateSearchAfter({ sort: 'name', after: checkpoint.slice(2, 4) });
  const encoded = name === null ? '~' : Buffer.from(name).toString('base64url');
  const key = ['name', doc, primaries, id ?? '~', encoded].join('.');
  // The sequence and three SHA-256 digests must fit the same 4 KiB SQL cursor.
  requireValue(Buffer.byteLength(key) + 212 <= 4096);
  return key;
}

/** One codec owns the two physical cursor layouts. These coordinates never
 * leave preparation. Public continuation always uses the sealed score and UUID. */
export function resumeScorePosition(previous: Frontier | undefined) {
  if (!previous) return { next: -1, version: 0, ordered: undefined };
  position(previous);
  return {
    next: previous[0] as number,
    version: previous[1] as number,
    ordered: previous.length === 2 ? undefined : { after: previous.slice(2, 4), primaries: previous[4] as number },
  };
}

export function advanceScorePosition(next: number, version: number, key: Frontier | undefined, primaries: number) {
  const successor = key ? [next, version + 1, ...key, primaries] : [next, version + 1];
  position(successor);
  return successor;
}

export function literalPosition(cursor: string) {
  const [key, sequence, plan, receipt, lease, extra] = cursor.split(':');
  const version = Number(sequence);
  requireValue(
    key &&
      String(version) === sequence &&
      plan &&
      digest.test(plan) &&
      receipt &&
      digest.test(receipt) &&
      lease &&
      digest.test(lease) &&
      extra === undefined,
  );
  const result: (string | number | null)[] = [Number(key), version];
  if (key.startsWith('name.')) {
    const [, doc, primaries, id, encoded] = key.split('.');
    requireValue(id && encoded !== undefined);
    result[0] = Number(doc);
    result.push(
      encoded === '~' ? null : Buffer.from(encoded, 'base64url').toString(),
      id === '~' ? null : id,
      Number(primaries),
    );
  }
  requireValue(position(result) === key);
  return result;
}

/** Compare the whole physical predecessor, including the seek key. Even an empty
 * final turn consumes a new version and must preserve the previous position. */
export function scoreCheckpoint(
  previous: Frontier | undefined,
  after: Frontier,
  examined: number,
  eof: boolean,
  plan: string,
) {
  const [doc, version] = previous ?? [-1, 0];
  const [next, sequence] = after;
  const before = previous ? position(previous) : '-1';
  const key = position(after);
  requireValue(
    typeof doc === 'number' &&
      typeof version === 'number' &&
      typeof next === 'number' &&
      sequence === version + 1 &&
      (!previous || previous.length === after.length) &&
      (examined ? next >= doc + examined : eof && next === doc && (!previous || before === key)),
  );
  if (after.length === 5) {
    requireValue(next === doc + examined && (!previous || previous[4] === after[4]));
    if (previous && examined) requireValue(compareTuple(previous.slice(2, 4), after.slice(2, 4), 'name') < 0);
  }
  return {
    predecessor: [before, version, plan, ''].join(':'),
    successor: [key, sequence, plan, ''].join(':'),
  };
}
