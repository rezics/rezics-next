import { VisibilityField, visibilityLabel } from '../../collection-visibility-field';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useId, useEffect, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../../../paraglide/messages.js';
import { getLocale } from '../../../../../paraglide/runtime.js';
import { publicationReadWithin } from '../collection-publication';
import { isRecord } from '../../../collection-records';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import {
  queryPublicationAddress,
  queryPublicationInput,
  type QueryPublicationInput,
  type QueryPublicationResult,
  type QueryPublicationStatus,
} from './query';

const statusDelays = [1_000, 3_000, 8_000];

type Address = { collectionId: string; id: string };
type Transport = {
  begin(input: QueryPublicationInput): Promise<QueryPublicationResult>;
  read(input: Address): Promise<QueryPublicationResult>;
};
type Attempt = { input: QueryPublicationInput; id: string | null; transport: Transport };

/** Recovery stores the request and accepted locator, never facts, a population or a credential. */
export function QueryPublicationView({
  subject,
  collectionId,
  revision,
  visibility,
  available = true,
  capture,
  isCurrent,
  canBegin,
  onReload,
}: {
  subject: string;
  collectionId: string;
  revision: number | null;
  available?: boolean;
  visibility?: 'private' | 'public' | 'unlisted' | null | undefined;
  capture(): Transport | null;
  isCurrent(): boolean;
  canBegin(): boolean;
  onReload?(): void;
}) {
  const storageKey = JSON.stringify(['collection-query-publication', subject, collectionId]);
  const collectionHref = `/${getLocale()}/collections/${encodeURIComponent(collectionId)}`;
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [status, setStatus] = useState<QueryPublicationStatus | null>(null);
  const [failure, setFailure] = useState<Extract<QueryPublicationResult, { ok: false }>['reason'] | null>(null);
  const [busy, setBusy] = useState(false);
  const [retentionProblem, setRetentionProblem] = useState(false);
  const live = useRef(true);
  const running = useRef(false);
  const [checks, setChecks] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!available || loaded) return;
    let saved: string | null = null;
    try {
      saved = sessionStorage.getItem(storageKey);
    } catch {
      setRetentionProblem(true);
    }
    if (saved !== null) {
      try {
        // Retained browser bytes are an external file boundary. Invalid bytes must not create a new request.
        const data: unknown = JSON.parse(saved);
        if (!isRecord(data)) throw new Error('Invalid retained publication request');
        const { id: retainedId, ...request } = data;
        const input = queryPublicationInput(request);
        if (input.collectionId !== collectionId) throw new Error('Invalid retained publication address');
        const id =
          retainedId === null ? null : queryPublicationAddress({ collectionId: input.collectionId, id: retainedId }).id;
        const transport = capture();
        if (!transport) return;
        setAttempt({ input, id, transport });
      } catch {
        setRetentionProblem(true);
      }
    }
    setLoaded(true);
  }, [storageKey, available, loaded, capture]);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  function persist(current: Attempt) {
    try {
      // A lost begin acknowledgement is recoverable with precisely the original key/body as well.
      sessionStorage.setItem(storageKey, JSON.stringify({ ...current.input, id: current.id }));
    } catch {
      setRetentionProblem(true);
    }
  }

  function retain(current: Attempt) {
    // Keep the exact request in memory even when the browser will not retain it.
    setAttempt(current);
    persist(current);
  }

  async function run(current: Attempt, firstDispatch = false, automatic = false) {
    if (running.current || !live.current || !available || !isCurrent() || (automatic && !current.id)) return;
    if (current.id) setChecks(automatic ? checks + 1 : 0);
    running.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const response = current.id
        ? current.transport.read({ collectionId, id: current.id })
        : current.transport.begin(current.input);
      const result = await publicationReadWithin<QueryPublicationResult>(response, 25_000, {
        ok: false,
        reason: 'unknown',
      });
      if (!live.current || !isCurrent()) return;
      if (!result.ok) {
        // A refusal after a lost acknowledgement cannot settle the original command.
        if (result.reason === 'stale' && firstDispatch) {
          try {
            sessionStorage.removeItem(storageKey);
          } catch {
            setRetentionProblem(true);
          }
          // Only a definite first refusal releases the original request for a new review.
          if (onReload) {
            setAttempt(null);
            onReload();
          }
        }
        setFailure(result.reason === 'stale' && !firstDispatch ? 'unknown' : result.reason);
        return;
      }
      if (
        result.status.collectionId !== collectionId ||
        (current.id && result.status.id !== current.id) ||
        result.status.visibility !== current.input.visibility
      ) {
        setFailure('unknown');
        return;
      }
      const accepted = { ...current, id: result.status.id };
      setAttempt(accepted);
      setStatus(result.status);
      if (result.status.phase === 'complete' || result.status.phase === 'refused') {
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          setRetentionProblem(true);
        }
      } else {
        persist(accepted);
      }
    } catch (error) {
      // A failed fetch cannot tell whether a dispatched command committed. Keep the original request.
      if (!(error instanceof TypeError)) throw error;
      if (live.current && isCurrent()) setFailure('unknown');
    } finally {
      running.current = false;
      if (live.current && isCurrent()) setBusy(false);
    }
  }

  function begin(target: 'public' | 'unlisted') {
    if (running.current || !loaded || revision === null || !canBegin() || attempt) return;
    const transport = capture();
    if (!transport) return;
    const current: Attempt = {
      input: { collectionId, revision, visibility: target, idempotencyKey: crypto.randomUUID() },
      id: null,
      transport,
    };
    setChecks(0);
    retain(current);
    void run(current, true);
  }

  const complete = status?.phase === 'complete';
  const refused = status?.phase === 'refused';
  const recovering = attempt && !complete && !refused && failure !== 'stale';
  const delay =
    available && recovering && attempt?.id && !failure && !busy
      ? status
        ? statusDelays[checks]
        : checks === 0
          ? 0
          : undefined
      : undefined;
  useVisibleRead(attempt, delay ?? null, () => {
    if (delay !== undefined && attempt?.id) void run(attempt, false, true);
  });
  if (!available || (revision === null && !attempt)) return null;
  return (
    <section
      className={attempt ? 'min-w-0 space-y-3' : 'min-w-0 space-y-4'}
      aria-label={attempt ? m.library_query_publication_attempt() : m.library_query_publication_visibility()}
    >
      {revision === null ? <h2 className="text-lg font-semibold">{m.library_query_publication_attempt()}</h2> : null}
      {retentionProblem && (!attempt || recovering) ? (
        <p role="status" className="text-sm leading-relaxed">
          {m.library_query_publication_visit_only()}
        </p>
      ) : null}
      {!attempt && failure === 'stale' ? <p role="alert">{m.library_publication_stale()}</p> : null}
      {!attempt && revision !== null ? (
        <PublicationConfirmation
          key={JSON.stringify([revision, visibility])}
          visibility={visibility}
          disabled={!loaded || !canBegin()}
          begin={begin}
        />
      ) : attempt ? (
        <>
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-medium">{visibilityLabel(status?.visibility ?? attempt.input.visibility)}</span>
            <span className="text-sm text-muted-foreground">
              {m.library_publication_revision({ revision: String(attempt.input.revision) })}
            </span>
          </p>
          {recovering && !retentionProblem ? <p className="text-sm">{m.library_query_publication_recovery()}</p> : null}
          {status && recovering && !failure && !busy ? <p role="status">{m.library_publication_pending()}</p> : null}
          {refused ? <p role="alert">{m.library_publication_denied()}</p> : null}
          {failure ? (
            <p role="alert">
              {failure === 'denied'
                ? m.library_publication_denied()
                : failure === 'stale'
                  ? m.library_publication_stale()
                  : failure === 'closed'
                    ? m.platform_closed_heading()
                    : m.library_query_publication_unknown()}
            </p>
          ) : null}
          {complete ? (
            <div role="status" className="space-y-2">
              <p>{m.library_query_publication_complete()}</p>
              <p className="break-all">
                {m.library_publication_published_generation({ generation: status.publication.generation })}
              </p>
              <a className={buttonVariants({ variant: 'link' })} href={collectionHref}>
                {m.library_publication_view()}
              </a>
            </div>
          ) : refused || failure === 'stale' ? null : delay !== undefined ? (
            <Button variant="outline" className="ui-control" onClick={() => setChecks(statusDelays.length)}>
              {m.library_query_publication_stop()}
            </Button>
          ) : (
            <Button className="ui-control" disabled={busy || !isCurrent()} onClick={() => void run(attempt)}>
              {attempt.id ? m.library_query_publication_status() : m.library_publication_retry()}
            </Button>
          )}
        </>
      ) : null}
      {busy ? <p role="status">{m.library_query_publication_loading()}</p> : null}
      {!complete && revision !== null ? (
        <a className={buttonVariants({ variant: 'link' })} href={collectionHref}>
          {m.library_publication_back()}
        </a>
      ) : null}
    </section>
  );
}

function PublicationConfirmation({
  visibility,
  disabled,
  begin,
}: {
  visibility: 'private' | 'public' | 'unlisted' | null | undefined;
  disabled: boolean;
  begin(target: 'public' | 'unlisted'): void;
}) {
  const warningId = useId();
  const [confirmed, setConfirmed] = useState(false);
  const [target, setTarget] = useState<'public' | 'unlisted'>(visibility === 'public' ? 'public' : 'unlisted');
  return (
    <>
      <VisibilityField
        publication
        value={target}
        disabled={disabled}
        onChange={(value) => {
          if (value !== 'private' && value !== target) {
            setTarget(value);
            setConfirmed(false);
          }
        }}
      />
      <p id={warningId} className="border-s-2 border-primary ps-3 text-sm leading-relaxed">
        {m.library_record_snapshot_warning()}
      </p>
      <label className="flex cursor-pointer items-start gap-3">
        <NativeCheckbox
          aria-describedby={warningId}
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
          className="mt-1 shrink-0"
          disabled={disabled}
        />
        <span>{m.library_query_publication_confirm()}</span>
      </label>
      <Button className="ui-control" disabled={disabled || !confirmed} onClick={() => begin(target)}>
        {m.library_query_publication_publish()}
      </Button>
    </>
  );
}
