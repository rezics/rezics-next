import {
  firstOnPage,
  hasTrialProgress,
  isGuestRoute,
  reviseStory,
  saveLimits,
  type GuestRoute,
  type SavePage,
} from '@rezics/narrata';
import * as v from 'valibot';
import {
  ReaderFailure,
  saveRequest,
  type Edition,
  type GamebookSource,
  type SaveRequest,
  type TrialOffer,
} from './contract';

type StoragePort = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const serial = v.pipe(v.number(), v.integer(), v.minValue(0));
const record = v.strictObject({
  id: v.pipe(v.string(), v.uuid()),
  subject: v.exactOptional(v.pipe(v.string(), v.minLength(1))),
  revision: serial,
  route: v.custom<GuestRoute>(isGuestRoute),
  // Keep the route only once. The receipt key and original preconditions reproduce the exact command.
  pending: v.optional(
    v.strictObject({
      key: v.pipe(v.string(), v.uuid()),
      generation: serial,
      expectedRevision: serial,
      language: v.optional(v.string()),
    }),
  ),
});
type Trial = v.InferOutput<typeof record>;

function tab(): StoragePort | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

function load(storage: StoragePort, key: string): Trial[] {
  const raw = storage.getItem(key);
  if (!raw) return [];
  try {
    const parsed = v.safeParse(v.array(record), JSON.parse(raw));
    if (parsed.success) return parsed.output;
  } catch {
    // Invalid local data grants neither a choice nor access to a chapter.
  }
  return [];
}

function store(storage: StoragePort, key: string, trials: Trial[]) {
  if (!trials.length) return storage.removeItem(key);
  // Reserve the two UUIDs, revision pair and language when accepting a visit.
  // JSON whitespace lets the claim and receipt replace that space in the same
  // atomic write, even when another part of the tab has filled its quota.
  // Include the permanent id in both measurements. The first optional field
  // needs a leading comma even when the saved record has no owner yet.
  const reserve = trials.reduce(
    (n, { id, subject, pending }) => n + Math.max(0, 448 - JSON.stringify({ id, subject, pending }).length),
    0,
  );
  storage.setItem(key, JSON.stringify(trials) + ' '.repeat(reserve));
}

function guest(source: GamebookSource, storage: StoragePort | undefined, key: string): GamebookSource {
  const { anchorKey, chapter, program, languages } = source;
  let current: Trial = { id: crypto.randomUUID(), revision: 0, route: { cursor: 0, visits: [] } };
  if (storage) {
    try {
      const trials = load(storage, key);
      const saved = trials.find((item) => !item.subject);
      if (saved) current = saved;
      else {
        // An empty or quota-restricted tab may support reads but reject the very first write.
        if (anchorKey) storage.removeItem(anchorKey);
        store(storage, key, [...trials, current]);
      }
    } catch {
      storage = undefined;
    }
  }
  async function read(step?: number): Promise<SavePage> {
    if (storage) {
      const fresh = load(storage, key).find((item) => !item.subject);
      if (!fresh || fresh.id !== current.id) throw new ReaderFailure('denied');
      current = fresh;
    }
    const { visits, ...rest } = current.route;
    const first = firstOnPage(step ?? rest.cursor);
    return {
      ...rest,
      count: visits.length,
      first,
      generation: 0,
      revision: current.revision,
      writable: true,
      lastRelease: null,
      visits: first ? visits.slice(first - 1, first - 1 + saveLimits.page) : [],
    };
  }
  return {
    ...(anchorKey && { anchorKey }),
    chapter,
    program,
    languages,
    read,
    trial: storage ? 'tab' : 'page',
    async save({ input }) {
      const { id, revision, route } = current;
      if (
        input.expectedRevision !== revision ||
        input.generation ||
        input.change.kind === 'import' ||
        input.change.kind === 'trash'
      )
        throw new ReaderFailure('conflict');
      const { visits, ...head } = route;
      const {
        head: { count, ...next },
        appended,
      } = reviseStory({ ...head, count: visits.length }, input);
      const candidate = { ...next, visits: visits.concat(appended) };
      if (count > saveLimits.trialVisits || !isGuestRoute(candidate)) throw new ReaderFailure('limit');
      const updated = { id, route: candidate, revision: revision + 1 };
      if (storage) {
        const trials = load(storage, key);
        const fresh = trials.find((item) => !item.subject);
        if (!fresh || fresh.id !== id || fresh.revision !== revision) throw new ReaderFailure('conflict');
        try {
          store(
            storage,
            key,
            trials.map((item) => (item === fresh ? updated : item)),
          );
        } catch {
          throw new ReaderFailure('limit');
        }
      }
      current = updated;
      return read();
    },
  };
}

function command({ route, pending }: Trial): SaveRequest | undefined {
  if (!pending) return;
  const { key, ...input } = pending;
  return v.parse(saveRequest, { key, input: { ...input, change: { kind: 'import', trial: route } } });
}

/** Only unsigned progress lives here. A new trial can arrive before an earlier transfer is confirmed.
 * Keep each reader's offers separate. Never put credentials, chapter bodies or private visits here. */
export function withTrial(
  source: GamebookSource,
  { catalogueId, release }: Edition,
  subject?: string,
  storage = tab(),
): GamebookSource {
  const key = ['rezics.trial', catalogueId, release].join('/');
  if (!subject) return guest(source, storage, key);
  if (!storage) return source;
  const port = storage;
  const mine = (item: Trial) => item.subject === subject;
  let offer: TrialOffer | undefined;

  function present(queue: Trial[]) {
    const first = queue.find(mine);
    if (!first) {
      offer = undefined;
      return;
    }
    const pending = command(first);
    const current: TrialOffer = {
      id: first.id,
      route: first.route,
      ...(pending && { pending }),
      dismiss() {
        try {
          const queue = load(port, key);
          const active = queue.find(mine);
          if (offer !== current || active?.id !== current.id || active.pending?.key !== current.pending?.key)
            return false;
          const remaining = queue.filter((item) => item !== active);
          store(port, key, remaining);
          present(remaining);
          return true;
        } catch {
          // Keep the offer and any receipt available when storage temporarily rejects a write.
          return false;
        }
      },
    };
    offer = current;
  }
  try {
    // Claim in place. Copying to another key can exceed the tab quota or leave a
    // second guest copy available to the next reader after an interrupted move.
    const queue = load(port, key);
    const incoming = queue.find((item) => !item.subject);
    if (incoming) {
      if (hasTrialProgress(incoming.route)) incoming.subject = subject;
      store(
        port,
        key,
        queue.filter((item) => item.subject),
      );
    }
    present(queue);
    if (!offer) return source;
  } catch {
    return source;
  }
  return {
    ...source,
    get offer() {
      return offer;
    },
    async save(request) {
      const active = offer;
      if (request.input.change.kind !== 'import') return source.save(request);
      if (
        !active ||
        request.input.change.trial !== active.route ||
        (active.pending && active.pending.key !== request.key)
      )
        throw new ReaderFailure('conflict');
      const { generation, expectedRevision, language } = request.input;
      const queue = load(port, key);
      const first = queue.find(mine);
      if (!first || first.id !== active.id || first.pending?.key !== active.pending?.key)
        throw new ReaderFailure('conflict');
      first.pending = { key: request.key, generation, expectedRevision, ...(language && { language }) };
      try {
        store(port, key, queue);
        active.pending = request;
      } catch {
        throw new ReaderFailure('limit');
      }
      try {
        const page = await source.save(request);
        active.dismiss();
        return page;
      } catch (error) {
        if (error instanceof ReaderFailure && error.applied) active.dismiss();
        else if (error instanceof ReaderFailure && error.kind !== 'uncertain' && error.kind !== 'denied') {
          const fresh = load(port, key);
          const saved = fresh.find(mine);
          if (saved?.pending?.key === request.key) {
            delete saved.pending;
            store(port, key, fresh);
            delete active.pending;
          }
        }
        throw error;
      }
    },
  };
}
