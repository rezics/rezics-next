import { firstOnPage, isGuestRoute, reviseStory, saveLimits, type GuestRoute, type SavePage } from '@rezics/narrata';
import * as v from 'valibot';
import { ReaderFailure, saveRequest, type Edition, type GamebookSource, type TrialOffer } from './contract';

type StoragePort = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const record = v.strictObject({
  revision: v.pipe(v.number(), v.integer(), v.minValue(0)),
  route: v.custom<GuestRoute>(isGuestRoute),
  pending: v.optional(saveRequest),
});

function tab(): StoragePort | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

function load(storage: StoragePort, key: string) {
  const raw = storage.getItem(key);
  if (!raw) return;
  try {
    const parsed = v.safeParse(record, JSON.parse(raw));
    if (parsed.success) return parsed.output;
  } catch {
    // Invalid local data grants neither a choice nor access to a chapter.
  }
}

function guest(source: GamebookSource, storage: StoragePort | undefined, key: string): GamebookSource {
  const { anchorKey, chapter, program, languages } = source;
  let revision = 0;
  let route: GuestRoute = { cursor: 0, visits: [] };
  if (storage) {
    try {
      const current = load(storage, key);
      if (current) ({ revision, route } = current);
      else {
        // An empty or quota-restricted tab may support reads but reject the very first write.
        if (anchorKey) storage.removeItem(anchorKey);
        storage.setItem(key, JSON.stringify({ revision, route }));
      }
    } catch {
      storage = undefined;
    }
  }
  async function read(step = route.cursor): Promise<SavePage> {
    const { visits, ...rest } = route;
    const first = firstOnPage(step);
    return {
      ...rest,
      count: visits.length,
      first,
      generation: 0,
      revision,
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
      if (
        input.expectedRevision !== revision ||
        input.generation ||
        input.change.kind === 'import' ||
        input.change.kind === 'erase'
      )
        throw new ReaderFailure('conflict');
      const { visits, ...head } = route;
      const {
        head: { count, ...next },
        appended,
      } = reviseStory({ ...head, count: visits.length }, input);
      const candidate = { ...next, visits: visits.concat(appended) };
      if (count > saveLimits.trialVisits || !isGuestRoute(candidate)) throw new ReaderFailure('limit');
      try {
        storage?.setItem(key, JSON.stringify({ route: candidate, revision: revision + 1 }));
      } catch {
        throw new ReaderFailure('limit');
      }
      route = candidate;
      revision++;
      return read();
    },
  };
}

/** Only unsigned progress lives here. The first signed-in reader in this tab can accept or discard it.
 * Never put credentials, chapter bodies or an account's private visits in the transfer record. */
export function withTrial(
  source: GamebookSource,
  { catalogueId, release }: Edition,
  subject?: string,
  storage = tab(),
): GamebookSource {
  const key = ['rezics.trial', catalogueId, release].join('/');
  if (!subject) return guest(source, storage, key);
  if (!storage) return source;
  const owned = key + '/' + subject;
  let offer: TrialOffer | undefined;
  try {
    const incoming = load(storage, key);
    if (incoming?.route.visits.length) {
      storage.setItem(owned, JSON.stringify(incoming));
      storage.removeItem(key);
    }
    const saved = load(storage, owned);
    if (!saved?.route.visits.length) return source;
    const { route, revision, pending } = saved;
    function dismiss() {
      offer = undefined;
      storage?.removeItem(owned);
    }
    offer = { route, ...(pending?.input.change.kind === 'import' && { pending }), dismiss };
    return {
      ...source,
      get offer() {
        return offer;
      },
      async save(request) {
        if (request.input.change.kind !== 'import' || !offer) return source.save(request);
        // Save the exact operation before sending. Reopening this tab must reuse its original precondition.
        try {
          storage.setItem(owned, JSON.stringify({ route, revision, pending: request }));
          offer.pending = request;
        } catch {
          throw new ReaderFailure('limit');
        }
        try {
          const page = await source.save(request);
          dismiss();
          return page;
        } catch (error) {
          if (error instanceof ReaderFailure && error.applied) dismiss();
          else if (error instanceof ReaderFailure && error.kind !== 'uncertain' && error.kind !== 'denied') {
            delete offer.pending;
            storage.setItem(owned, JSON.stringify({ route, revision }));
          }
          throw error;
        }
      },
    };
  } catch {
    // A storage restriction never prevents a signed-in reader from opening their own save.
    return source;
  }
}
