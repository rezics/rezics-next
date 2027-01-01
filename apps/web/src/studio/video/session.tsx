import type {
  VideoCallOptions,
  VideoClient,
  VideoPlayback,
  VideoPublication,
  VideoResponse,
  VideoSubmission,
} from '@rezics/definitions/video';
import { Button } from '@rezics/ui/shadcn/button';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import type { RealmChoice, RealmPickerSource } from '../../community/realm-picker';
import type { searchSubjectChoices } from '../../subject/choice-search';
import type { Locale } from '../../paraglide/runtime.js';
import type { VideoAddress } from './address';
import type { VideoCopy } from './copy';

export type { VideoAddress };
export type Studio = {
  client: VideoClient;
  searchWorks: typeof searchSubjectChoices;
  realms?: RealmPickerSource;
  releaseRealm: (
    realmId: string,
    accountId: string,
    signal: AbortSignal,
  ) => Promise<RealmChoice & { contextId: string | null; visibility: 'protected' | 'public' }>;
  accountId: string;
  locale: Locale;
  copy: VideoCopy;
  current: () => boolean;
  dirty: RefObject<boolean>;
  go: (address: VideoAddress, replace?: boolean) => void;
  producer: () => Promise<typeof import('../../video/producer')>;
  preview: (playback: VideoPlayback, title: string) => ReactNode;
};

export type VideoServices = Pick<Studio, 'client' | 'searchWorks' | 'realms' | 'releaseRealm'>;
export const VideoServicesContext = createContext<VideoServices | null>(null);

export const Session = createContext<Studio | null>(null);
export function useStudio() {
  const studio = useContext(Session);
  if (!studio) throw new Error('Video Studio requires a signed-in visit');
  return studio;
}

export function failureStatus(error: unknown) {
  return error && typeof error === 'object' && 'status' in error && typeof error.status === 'number' ? error.status : 0;
}

function commandEffect(error: unknown) {
  return error && typeof error === 'object' && 'effectStatus' in error ? error.effectStatus : undefined;
}

function message(copy: VideoCopy, error: unknown, writing: boolean) {
  if (writing && commandEffect(error) === 'applied') return copy.savedReadFailed;
  if (writing && commandEffect(error) === 'unknown') return copy.uncertain;
  const status = failureStatus(error);
  if (status === 401 || status === 403) return copy.noAccess;
  if (status === 404) return copy.missing;
  if (status === 413) return copy.capacityError;
  if (status === 409 || status === 412) return copy.stale;
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) return copy.invalid;
  return writing ? copy.uncertain : copy.missing;
}

/** One visible result only. A retired read cannot replace a different cursor, draft or digest. */
export function useRead<T>(key: string | undefined, read: (signal: AbortSignal) => Promise<T>) {
  const { current } = useStudio();
  const [version, retry] = useState(0);
  const [result, set] = useState<{ key: string; version: number; value?: T; error?: unknown }>();
  useLayoutEffect(() => {
    if (!key) {
      set(undefined);
      return;
    }
    if (!current()) return;
    const controller = new AbortController();
    const { signal } = controller;
    void read(signal).then(
      (value) => {
        if (!signal.aborted && current()) set({ key, version, value });
      },
      (error) => {
        if (!signal.aborted && current()) set({ key, version, error });
      },
    );
    return () => controller.abort();
  }, [key, version]);
  const active = result?.key === key && result?.version === version ? result : undefined;
  return {
    value: active?.value,
    error: active?.error,
    loading: !!key && !active,
    refresh: () => retry((n) => n + 1),
    replace(value: T) {
      if (key) set({ key, version, value });
    },
  };
}

export function Reading({ read }: { read: Pick<ReturnType<typeof useRead>, 'loading' | 'error' | 'refresh'> }) {
  const { copy } = useStudio();
  if (read.loading) return <p role="status">{copy.wait}</p>;
  if (!read.error) return null;
  return (
    <div role="alert" className="video-row">
      <p>{message(copy, read.error, false)}</p>
      <Button type="button" variant="outline" onClick={read.refresh}>
        {copy.retry}
      </Button>
    </div>
  );
}

type Receipt = VideoSubmission | VideoResponse['trash'] | VideoResponse['restrict'] | VideoResponse['retire'];
export type ReplacementReview = { previous: VideoPublication; known: string[] };
type Intent = {
  replacement?: ReplacementReview;
  write: (options: VideoCallOptions) => Promise<Receipt>;
  applied?: (record: VideoSubmission) => void;
  savedWithoutRecord?: () => void;
  idempotencyKey: string;
};

export function useCommand(reload: () => void, apply?: (record: VideoSubmission) => void) {
  const { current, copy, dirty, go } = useStudio();
  const active = useRef<AbortController | null>(null);
  const [pending, busy] = useState(false);
  const [problem, fail] = useState<{ error: unknown; retry?: Intent }>();
  const [replacement, setReplacement] = useState<ReplacementReview>();
  const [receipt, saved] = useState(false);
  const needsRead = commandEffect(problem?.error) === 'applied';
  const locked = pending || !!problem?.retry || needsRead;
  const alert = useRef<HTMLDivElement>(null);
  useLayoutEffect(
    () => () => {
      active.current?.abort();
      dirty.current = false;
    },
    [],
  );
  useEffect(() => {
    if (problem || receipt) alert.current?.focus();
  }, [problem, receipt]);

  async function execute(intent: Intent) {
    if (!current() || active.current) return;
    const request = new AbortController();
    active.current = request;
    busy(true);
    saved(false);
    setReplacement(undefined);
    fail(undefined);
    dirty.current = true;
    let updated: Receipt;
    try {
      updated = await intent.write({ signal: request.signal, idempotencyKey: intent.idempotencyKey });
    } catch (error) {
      if (request.signal.aborted || !current()) return;
      const status = failureStatus(error);
      const effect = commandEffect(error);
      const uncertain =
        effect === 'unknown' ||
        (effect !== 'applied' && (!status || status >= 500 || status === 408 || status === 429));
      if (effect === 'applied') {
        setReplacement(intent.replacement);
        dirty.current = false;
        intent.savedWithoutRecord?.();
      }
      fail({ error, ...(uncertain ? { retry: intent } : {}) });
      return;
    } finally {
      if (!request.signal.aborted) {
        active.current = null;
        busy(false);
      }
    }
    if (request.signal.aborted || !current()) return;
    dirty.current = false;
    saved(true);
    setReplacement(intent.replacement);
    if ('packageRevisionId' in updated) (intent.applied ?? apply ?? reload)(updated);
    else if ('workRevision' in updated) reload();
    else if (updated.state === 'retired') go({ queue: 'managed' }, true);
    else go({}, true);
  }
  const notice = (
    <div ref={alert} tabIndex={-1} className="video-notice" role={problem ? 'alert' : 'status'}>
      {problem ? (
        <>
          <p>{message(copy, problem.error, true)}</p>
          {problem.retry ? (
            <Button type="button" onClick={() => problem.retry && void execute(problem.retry)}>
              {copy.retryWrite}
            </Button>
          ) : needsRead || [401, 403, 404, 409, 412].includes(failureStatus(problem.error)) ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                dirty.current = false;
                fail(undefined);
                reload();
              }}
            >
              {copy.refresh}
            </Button>
          ) : null}
        </>
      ) : pending ? (
        copy.wait
      ) : receipt ? (
        copy.success
      ) : null}
    </div>
  );
  return {
    notice,
    locked,
    needsRead,
    replacement,
    replaceRelease(write: Intent['write'], previous: VideoPublication, record: VideoSubmission) {
      if (locked) return;
      void execute({
        write,
        idempotencyKey: crypto.randomUUID(),
        replacement: { previous, known: record.publications.map((p) => p.id) },
      });
    },
    clear() {
      if (locked) return;
      fail(undefined);
      saved(false);
      setReplacement(undefined);
    },
    run(write: Intent['write'], applied?: Intent['applied'], savedWithoutRecord?: Intent['savedWithoutRecord']) {
      if (locked) return;
      void execute({
        write,
        ...(applied ? { applied } : {}),
        ...(savedWithoutRecord ? { savedWithoutRecord } : {}),
        idempotencyKey: crypto.randomUUID(),
      });
    },
  };
}

export type Command = ReturnType<typeof useCommand>;
