import { positionKey } from './position-key';

// The same native cursor can appear in several feeds. Isolate its 19 preceding
// membership masks by principal, selection, order and exact set of percentage rules.
const key = 'rezics.feeds.limits';
type Checkpoint = [string, number[]];
const limit = 192;
let cache: Map<string, number[]> | undefined;

function checkpoints() {
  if (cache) return cache;
  const result = new Map<string, number[]>();
  if (typeof window === 'undefined') return result;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw && raw.length <= 32_768) {
      const saved = JSON.parse(raw);
      if (Array.isArray(saved))
        for (const [hash, tail] of saved.slice(-limit)) {
          if (
            typeof hash === 'string' &&
            /^[0-9a-f]{64}$/u.test(hash) &&
            Array.isArray(tail) &&
            tail.length <= 19 &&
            tail.every((mask) => Number.isInteger(mask) && mask >= 0 && mask < 16)
          )
            result.set(hash, tail);
        }
    }
  } catch {
    // Storage is optional. In-memory limits still carry across page boundaries.
  }
  cache = result;
  return result;
}

export function capHistory(scope: string | undefined, cursor?: string) {
  if (!scope || !cursor) return [];
  return checkpoints().get(positionKey(JSON.stringify([scope, cursor]))) ?? [];
}

export function capCheckpoint(scope: string, cursor: string, tail: number[]): Checkpoint {
  return [positionKey(JSON.stringify([scope, cursor])), tail];
}

export function rememberCaps(entries: Checkpoint[]) {
  if (!entries.length) return;
  const history = checkpoints();
  let changed = false;
  for (const [hash, tail] of entries) {
    const prior = history.get(hash);
    if (prior && prior.length === tail.length && prior.every((mask, i) => mask === tail[i])) continue;
    history.delete(hash);
    history.set(hash, tail);
    changed = true;
  }
  if (!changed) return;
  while (history.size > limit) history.delete(history.keys().next().value!);
  try {
    window.sessionStorage.setItem(key, JSON.stringify([...history]));
  } catch {
    // Future reads can still recover the in-memory checkpoints.
  }
}
