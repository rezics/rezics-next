import { readSparseWindows } from '../../search/read-sparse-windows';

type Reading =
  | { ok: false }
  | {
      ok: true;
      rows: readonly unknown[];
      stream?: { key: string } | undefined;
      caughtUp: boolean;
      next: string | null;
    };
type Failure = { ok: false; reason: 'invalid' | 'unavailable' };
type Address = { cursor?: string; stream?: string };

export function emptyPartNext(page: Reading) {
  return page.ok && page.caughtUp && page.stream && !page.rows.length ? page.next : null;
}

/** A single page choice may cross empty native pages. Keep its stream and revision,
 * and return the last attempted address even when that read failed. */
export async function readPartWindows<A extends Address, P extends Reading>(options: {
  start: A;
  seed?: P | undefined;
  signal: AbortSignal;
  current: () => boolean;
  exact: boolean;
  prior?: readonly (string | undefined)[];
  read: (address: A) => Promise<P>;
  pin?: (page: P) => Partial<A>;
  matches?: (page: P, address: A) => boolean;
}) {
  let address = options.start;
  let nextAddress = address;
  let seed = options.seed;
  const invalid: Failure = { ok: false, reason: 'invalid' };
  const batch = await readSparseWindows<P | Failure>({
    cursor: address.cursor ?? null,
    signal: options.signal,
    current: options.current,
    prior: options.prior ?? [],
    read: async (): Promise<P | Failure> => {
      address = nextAddress;
      let page: P;
      try {
        page = seed ?? (await options.read(address));
        seed = undefined;
      } catch {
        return { ok: false, reason: 'unavailable' };
      }
      if (!page.ok) return page;
      if ((address.stream && page.stream?.key !== address.stream) || options.matches?.(page, address) === false)
        return invalid;
      if (page.next && page.stream) {
        nextAddress = { ...address, ...options.pin?.(page), stream: page.stream.key, cursor: page.next };
      }
      return page;
    },
    next: (page) => (options.exact ? null : emptyPartNext(page)),
  });
  return { address, value: batch.reason === 'cycle' ? invalid : batch.value };
}
