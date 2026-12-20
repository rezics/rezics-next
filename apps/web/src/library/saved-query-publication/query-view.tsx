import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, useEffect, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { publicationReadWithin } from '../collection-publication';
import { isRecord } from '../collection-records';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import {
  queryPublicationAddress,
  queryPublicationInput,
  type QueryPublicationInput,
  type QueryPublicationResult,
  type QueryPublicationStatus,
} from './query';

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
  capture,
  isCurrent,
  canBegin,
}: {
  subject: string;
  collectionId: string;
  revision: number;
  visibility?: 'private' | 'public' | 'unlisted' | null | undefined;
  capture(): Transport | null;
  isCurrent(): boolean;
  canBegin(): boolean;
}) {
  const visibilitySelectId = useId();
  const storageKey = JSON.stringify(['collection-query-publication', subject, collectionId]);
  const collectionHref = `/${getLocale()}/collections/${encodeURIComponent(collectionId)}`;
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [status, setStatus] = useState<QueryPublicationStatus | null>(null);
  const [failure, setFailure] = useState<Extract<QueryPublicationResult, { ok: false }>['reason'] | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [target, setTarget] = useState<'public' | 'unlisted'>(visibility === 'public' ? 'public' : 'unlisted');
  const [retentionProblem, setRetentionProblem] = useState(false);
  const live = useRef(true);
  const running = useRef(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    live.current = true;
    let saved: string | null = null;
    try {
      saved = sessionStorage.getItem(storageKey);
    } catch {
      setRetentionProblem(true);
      setConfirmed(false);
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
        if (transport) setAttempt({ input, id, transport });
      } catch {
        setRetentionProblem(true);
        setConfirmed(false);
      }
    }
    setLoaded(true);
    return () => {
      live.current = false;
    };
  }, [storageKey]);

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

  async function run(current: Attempt) {
    if (running.current || !isCurrent()) return;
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
        setFailure(result.reason);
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

  function begin() {
    if (running.current || !loaded || !confirmed || !canBegin() || attempt) return;
    const transport = capture();
    if (!transport) return;
    const current: Attempt = {
      input: { collectionId, revision, visibility: target, idempotencyKey: crypto.randomUUID() },
      id: null,
      transport,
    };
    retain(current);
    void run(current);
  }

  const complete = status?.phase === 'complete';
  const refused = status?.phase === 'refused';
  const visibilityOptions = [
    { value: 'unlisted', label: m.library_visibility_unlisted() },
    { value: 'public', label: m.library_visibility_public() },
  ];
  return (
    <section className="min-w-0 space-y-4" aria-labelledby="query-publication-heading">
      <h1 id="query-publication-heading" className="text-xl font-semibold">
        {m.library_query_publication_heading()}
      </h1>
      <p className="text-muted-foreground">{m.library_query_publication_description()}</p>
      <p>{m.library_publication_privacy()}</p>
      {retentionProblem ? <p role="alert">{m.library_query_publication_unknown()}</p> : null}
      {!attempt ? (
        <>
          <Field className="min-w-0 flex-row flex-wrap items-center gap-3">
            <FieldLabel id={`${visibilitySelectId}-label`} htmlFor={visibilitySelectId}>
              {m.library_query_publication_visibility()}
            </FieldLabel>
            <Select<string, false>
              items={visibilityOptions}
              disabled={busy}
              value={target}
              onValueChange={(value) => {
                if (value === 'public' || value === 'unlisted') setTarget(value);
              }}
            >
              <SelectTrigger id={visibilitySelectId} aria-labelledby={`${visibilitySelectId}-label`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {visibilityOptions.map(({ value, label, ...itemProps }) => (
                    <SelectItem key={value ?? ''} value={value} {...itemProps}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <label className="flex items-start gap-3">
            <NativeCheckbox
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-1 shrink-0"
              disabled={busy}
            />
            <span>
              {m.library_query_publication_confirm()}{' '}
              <strong className="block mt-1 font-medium">{m.library_record_snapshot_warning()}</strong>
            </span>
          </label>
          <Button className="ui-control" disabled={!loaded || !confirmed || busy || !canBegin()} onClick={begin}>
            {m.library_query_publication_publish()}
          </Button>
        </>
      ) : (
        <>
          {!retentionProblem ? <p>{m.library_query_publication_recovery()}</p> : null}
          {status && !complete && !refused ? <p role="status">{m.library_publication_pending()}</p> : null}
          {refused ? <p role="alert">{m.library_publication_denied()}</p> : null}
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
          ) : (
            <Button className="ui-control" disabled={busy || !isCurrent() || refused} onClick={() => void run(attempt)}>
              {attempt.id ? m.library_query_publication_status() : m.library_publication_retry()}
            </Button>
          )}
        </>
      )}
      {busy ? <p role="status">{m.library_query_publication_loading()}</p> : null}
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
      <a className={buttonVariants({ variant: 'link' })} href={collectionHref}>
        {m.library_publication_back()}
      </a>
    </section>
  );
}
