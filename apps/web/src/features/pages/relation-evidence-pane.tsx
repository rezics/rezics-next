import { useQueryClient } from '@tanstack/react-query';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { CandidateValue } from './scalar-value';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale, isLocale } from '../../paraglide/runtime.js';
import { browserObservation } from '../../reader/lifetime/index';
import { qualifiedNotes } from '../../subject/qualified-relations';
import { loadRelationEvidence } from './relation-evidence-actions';
import type { RelationEvidenceAddress, RelationEvidenceRead } from './relation-evidence';

const actionClass = 'h-auto min-h-11 min-w-11 max-w-full whitespace-normal [overflow-wrap:anywhere]';
type Reader = (address: RelationEvidenceAddress, signal: AbortSignal) => Promise<RelationEvidenceRead>;
type Page = Extract<RelationEvidenceRead, { kind: 'ready' }>;
type Failure = Exclude<RelationEvidenceRead, Page>['kind'];
type State = { page?: Page; pending: boolean; failure?: Failure; cursor?: string };

/** The reader lifetime includes replacement with the same account and navigation to another relation window. */
export function RelationEvidencePane({
  address,
  relationLabel,
  locale,
  close,
  visit,
}: {
  address: RelationEvidenceAddress;
  relationLabel?: string | undefined;
  locale: string;
  close: string;
  visit: string;
}) {
  const observation = browserObservation(useQueryClient());
  const session = useSyncExternalStore(observation.subscribe, observation.getSnapshot, observation.getServerSnapshot);
  if (session.state !== 'signed-in' && session.state !== 'signed-out') return null;
  const expectedReader = session.state === 'signed-in' ? session.observation.subject : null;
  return (
    <RelationEvidenceWindow
      key={JSON.stringify([visit, address, locale, session.state === 'signed-in' ? session.observation.id : null])}
      address={address}
      relationLabel={relationLabel}
      locale={locale}
      close={close}
      isCurrent={() => observation.getSnapshot() === session}
      read={(input, signal) => loadRelationEvidence({ data: { ...input, locale, expectedReader }, signal })}
    />
  );
}

export function RelationEvidenceWindow({
  address,
  relationLabel,
  locale,
  close,
  isCurrent,
  read,
}: {
  address: RelationEvidenceAddress;
  relationLabel?: string | undefined;
  locale: string;
  close: string;
  isCurrent: () => boolean;
  read: Reader;
}) {
  const [state, setState] = useState<State>({ pending: true });
  useLoadingFeedback(state.pending && !!state.page);
  const latest = useRef({ address, isCurrent, read });
  latest.current = { address, isCurrent, read };
  const request = useRef<AbortController | null>(null);
  async function load(cursor?: string) {
    if (request.current || !latest.current.isCurrent()) return;
    const controller = new AbortController();
    request.current = controller;
    const active = () => !controller.signal.aborted && latest.current.isCurrent();
    setState((previous) => ({ ...(previous.page ? { page: previous.page } : {}), pending: true }));
    const result = await latest.current
      .read({ ...latest.current.address, ...(cursor === undefined ? {} : { cursor }) }, controller.signal)
      .catch((): RelationEvidenceRead => ({ kind: 'unavailable' }));
    if (request.current === controller) request.current = null;
    if (!active()) return;
    if (result.kind === 'ready') {
      setState((previous) => {
        if (cursor === undefined || !previous.page) return { page: result, pending: false };
        const candidates = new Map(previous.page.candidates.map((row) => [row.id, row]));
        for (const row of result.candidates) candidates.set(row.id, row);
        return { page: { ...result, candidates: [...candidates.values()] }, pending: false };
      });
      return;
    }
    setState((previous) => ({
      ...(result.kind === 'unavailable' && previous.page ? { page: previous.page } : {}),
      failure: result.kind,
      pending: false,
      ...(result.kind === 'unavailable' && cursor !== undefined ? { cursor } : {}),
    }));
  }
  useEffect(() => {
    void load();
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, []);

  const options = { locale: isLocale(locale) ? locale : getLocale() };
  const action = cn(buttonVariants({ variant: 'outline' }), actionClass);
  return (
    <section
      data-slot="relation-evidence"
      aria-labelledby="relation-evidence-title"
      aria-busy={state.pending}
      className="min-w-0 space-y-4 border-y py-5 wrap-anywhere"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 id="relation-evidence-title" className="text-2xl font-semibold tracking-tight">
          {m.relation_evidence_title({}, options)}
        </h2>
        <a data-slot="relation-evidence-close" href={close} className={action}>
          {m.relation_evidence_close({}, options)}
        </a>
      </div>
      {state.page && relationLabel && <p className="font-medium">{relationLabel}</p>}
      {state.pending && <p role="status">{m.sources_loading({}, options)}</p>}
      {state.failure && (
        <p role="alert">
          {state.failure === 'denied'
            ? m.sources_denied({}, options)
            : state.failure === 'stale'
              ? m.sources_conflict({}, options)
              : m.sources_unavailable({}, options)}
        </p>
      )}
      {state.page &&
        (state.page.candidates.length ? (
          <ol className="divide-y divide-border">
            {state.page.candidates.map((candidate) => (
              <EvidenceCandidate key={candidate.id} candidate={candidate} locale={locale} />
            ))}
          </ol>
        ) : !state.pending && !state.failure ? (
          <p>{m.relation_evidence_empty({}, options)}</p>
        ) : null)}
      {!state.pending && state.failure && state.failure !== 'denied' && (
        <Button type="button" variant="outline" className={actionClass} onClick={() => void load(state.cursor)}>
          {m.sources_retry({}, options)}
        </Button>
      )}
      {!state.pending && !state.failure && state.page?.next && (
        <Button
          type="button"
          variant="outline"
          className={actionClass}
          onClick={() => void load(state.page?.next ?? undefined)}
        >
          {m.subject_section_more({ label: m.relation_evidence_title({}, options) }, options)}
        </Button>
      )}
    </section>
  );
}

function EvidenceCandidate({ candidate, locale }: { candidate: Page['candidates'][number]; locale: string }) {
  const options = { locale: isLocale(locale) ? locale : getLocale() };
  const decision = {
    accepted: m.relation_evidence_accepted,
    rejected: m.relation_evidence_rejected,
    abstained: m.relation_evidence_abstained,
  };
  const rank = {
    preferred: m.candidate_rank_preferred,
    normal: m.candidate_rank_normal,
    deprecated: m.changes_rank_deprecated,
  };
  const notes = qualifiedNotes(candidate.statement, {}, locale);
  const citations = candidate.statement.references;
  const labels = [
    m.changes_revision({ revision: candidate.revision }, options),
    candidate.decision && decision[candidate.decision]({}, options),
    candidate.rank && rank[candidate.rank]({}, options),
    candidate.retracted && m.candidate_retracted({}, options),
  ].filter(Boolean);
  return (
    <li className="min-w-0 space-y-2 py-4" data-slot="relation-evidence-candidate">
      <p className="font-medium">{labels.join(' · ')}</p>
      {notes.map((note, index) => (
        <p key={index} className="text-sm text-muted-foreground">
          {note.text}
        </p>
      ))}
      {citations.length ? (
        <section className="space-y-2 text-sm" aria-label={m.sources_citations({}, options)}>
          <h3 className="font-medium">{m.sources_citations({}, options)}</h3>
          <ol className="space-y-2">
            {citations.map((group, index) => (
              <li
                key={index}
                className="min-w-0 space-y-1 border-s-2 border-border ps-3 [&_a]:underline [&_a]:underline-offset-4"
              >
                {group.parts.length
                  ? group.parts.map((part, at) => (
                      <div key={at}>
                        <CandidateValue snak={part} related={{}} locale={locale} />
                      </div>
                    ))
                  : m.value_reference_unavailable({}, options)}
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">{m.sources_no_citations({}, options)}</p>
      )}
    </li>
  );
}
