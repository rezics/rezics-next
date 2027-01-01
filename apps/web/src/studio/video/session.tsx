import type {
  VideoCallOptions,
  VideoClient,
  VideoPlayback,
  VideoPublication,
  VideoResponse,
  VideoSubmission,
} from '@rezics/definitions/video';
import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { usePageResultFocus } from '@rezics/ui/hooks/use-page-result-focus';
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
    failed(error: unknown) {
      if (key) set({ key, version, error });
    },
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

type Check = (signal: AbortSignal) => Promise<ReactNode>;
type CommandOptions = {
  reload: () => void;
  apply?: (record: VideoSubmission) => void;
  inspect?: Check;
  read?: Pick<ReturnType<typeof useRead>, 'loading' | 'error'>;
};

function delayAfter(error: unknown) {
  if (!error || typeof error !== 'object' || !('retryAfter' in error) || typeof error.retryAfter !== 'number') return 0;
  return Math.max(0, error.retryAfter * 1000);
}

export function useCommand({ reload, apply, inspect, read }: CommandOptions) {
  const { current, copy, dirty, go } = useStudio();
  const active = useRef<AbortController | null>(null);
  const [pending, busy] = useState(false);
  const [problem, fail] = useState<{ error: unknown; retry?: Intent; check?: string }>();
  const [replacement, setReplacement] = useState<ReplacementReview>();
  const [receipt, saved] = useState(false);
  const latest = useRead(problem?.check, async (signal) => {
    await nextVisibleRead(signal, delayAfter(problem?.error));
    if (!current() || !inspect) throw new DOMException('Retired', 'AbortError');
    return inspect(signal);
  });
  const locked = pending || !!problem?.retry;
  const heading = useRef<HTMLHeadingElement>(null);
  const focus = usePageResultFocus(dirty);
  const alert = useRef<HTMLDivElement>(null);
  useLayoutEffect(
    () => () => {
      active.current?.abort();
      dirty.current = false;
    },
    [],
  );
  useEffect(() => {
    if (pending || !current()) return;
    if (problem || (receipt && read?.error)) focus.settle(alert.current);
    else if (receipt && !read?.loading) focus.settle(heading.current);
  }, [problem, receipt, read?.loading, read?.error, pending]);

  async function execute(intent: Intent) {
    if (!current() || active.current) return;
    const request = new AbortController();
    active.current = request;
    if (document.activeElement instanceof HTMLElement) focus.capture(document.activeElement);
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
        saved(true);
        await nextVisibleRead(request.signal, delayAfter(error)).catch(() => {});
        if (!request.signal.aborted && current()) reload();
        return;
      }
      const check = inspect && (uncertain || status === 409 || status === 412) && ![401, 403, 404].includes(status);
      fail({ error, ...(uncertain ? { retry: intent } : {}), ...(check ? { check: crypto.randomUUID() } : {}) });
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
  const notice =
    problem || pending || (receipt && read?.error) ? (
      <div ref={alert} tabIndex={-1} className="video-notice scroll-mt-20" role={problem ? 'alert' : 'status'}>
        {problem ? (
          <>
            <p>{message(copy, problem.error, true)}</p>
            {problem.check && (
              <>
                <Reading read={latest} />
                {latest.value && (
                  <div className="video-row basis-full">
                    <strong>{copy.current}</strong>
                    {latest.value}
                  </div>
                )}
              </>
            )}
            {problem.retry && (
              <Button type="button" onClick={() => problem.retry && void execute(problem.retry)}>
                {copy.retryWrite}
              </Button>
            )}
            {problem.check && latest.value && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  dirty.current = false;
                  fail(undefined);
                  reload();
                }}
              >
                {copy.discard}
              </Button>
            )}
          </>
        ) : pending ? (
          copy.wait
        ) : (
          copy.success
        )}
      </div>
    ) : null;
  return {
    notice,
    locked,
    heading,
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
