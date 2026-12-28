import { replyReference, replySelector } from '../../threads/exact-revision-href';
import { loadSourceUpdates } from '../../features/catalogue/source-updates-actions';
import { galleryItemHref } from '../../features/catalogue/subject-gallery/return';
import { CorrectionEntry } from '../../features/catalogue/correction-entry';
import { CandidateReviewEntry } from '../../subject/candidate-review';
import { SubjectEditHeading } from '../../features/catalogue/subject-edit-layout';
import { editorRequest } from '../../features/catalogue/editor-request';
import { useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { candidateSession, useCandidateWork } from '../../subject/candidate-lifetime';
import { readSubjectCandidates, confirmSubjectCandidate } from '../../features/pages/curate-actions';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore, type ReactElement } from 'react';
import { createFileRoute, Link, notFound, redirect, useLocation } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { StatementEditor, EditorFailure } from '../../features/catalogue/statement-editor-view';
import {
  readCorrection,
  readPublicCorrection,
  submitCorrection,
  readCorrectionReview,
  confirmCorrection,
} from '../../features/catalogue/statement-editor-actions';
import { OpeningCountReview } from '../../books/opening-count-review';
import { SubjectFacts, type CountSuggestion } from '../../features/catalogue/subject-facts-view';
import { submitFactCorrection } from '../../features/catalogue/subject-facts-actions';
import { csrfHeaders } from '../../session/browser-state';
import { useSession } from '../../session/query';
import { getLocale } from '../../paraglide/runtime';
import { m } from '../../paraglide/messages.js';
import { canonicalRedirect, keepSearch } from '../../subject/subject-href';
import { changeOwnContribution, rereadOwnContribution } from '../../features/catalogue/contribution-lifecycle-actions';
import { readSubjectContext, confirmSubjectContext } from '../../features/catalogue/context-curation-actions';
import { candidateContext } from '../../subject/candidates';
import { providerQueueReturnForReview } from '../../features/import-review/provider-queue';
import { providerSessionSource } from '../../features/import-review/provider-visit';
import {
  subjectChangesReturnForCorrection,
  subjectChangesReturnForReview,
} from '../../features/catalogue/subject-changes-navigation';
import { captureCandidateSession } from '../../subject/candidate-lifetime';
import {
  factsGlobalVisitHref,
  factsCorrectionIntentFits,
  factsPublicVisitUnsupported,
  parseFactsPublicVisit,
} from '../../features/catalogue/facts-public-visit';
import { FactsPublicReturnLink, FactsPublicVisitNotice } from '../../features/catalogue/subject-facts-entry';
import { Button } from '@rezics/ui/shadcn/button';
import { subjectGraphVisitReturn } from '../../features/pages/subject-visit-navigation';
import { subjectHref } from '../../subject/subject-href';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function retireFactsPublicVisit(search: string): string {
  const query = search.split('#', 1)[0] ?? '';
  if (!query.startsWith('?')) return search;
  const params = new URLSearchParams(query);
  if (
    !params.has('origin') &&
    !params.has('publicReturn') &&
    (!params.has('returnTo') || ['queue', 'changes', 'sources'].includes(params.get('returnTo')!))
  )
    return search;
  // Retire the old observation and all correction interpretation on the redirected identity.
  // The invalid marker keeps the user on an explicit recovery screen instead of opening a bare editor.
  return '?origin=!';
}

const canonicalEditor = createServerFn({ method: 'GET', strict: false })
  .validator((value: { id: string; slug: string; locale: string; search: string }) => {
    if (
      !value ||
      typeof value.id !== 'string' ||
      value.id.length > 128 ||
      typeof value.slug !== 'string' ||
      value.slug.length > 128 ||
      typeof value.locale !== 'string' ||
      typeof value.search !== 'string' ||
      !factsCorrectionIntentFits(value.search, value.locale)
    )
      throw notFound();
    return value;
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const { kernelClient } = await import('../../kernel/client');
    const { loadSubject } = await import('../../subject/load-subject');
    const canonical = await loadSubject(kernelClient(data.locale), data.id, data.locale as never);
    if (canonical.kind === 'missing') throw notFound();
    // The subject editor keeps the canonical subject id even when reading uses an account address.
    if (canonical.value.id !== data.id || canonical.value.slug !== data.slug) {
      const { subjectHref } = await import('../../subject/subject-href');
      throw redirect(
        canonicalRedirect(
          `${subjectHref({ id: canonical.value.id, label: canonical.value.label }, data.locale).href}/edit`,
          canonical.value.id !== data.id && new URLSearchParams(data.search).has('reply')
            ? '?origin=!'
            : retireFactsPublicVisit(data.search),
        ),
      );
    }
    return {
      id: canonical.value.id,
      label: canonical.value.label,
      typeId: canonical.value.subject.type,
      summary: canonical.value.read.summary,
    };
  });

export const Route = createFileRoute('/subjects/$id_/$slug_/edit')({
  staticData: { publicCache: false },
  validateSearch: (input: Record<string, unknown>) => {
    const origin =
      typeof input.origin === 'string'
        ? input.origin
        : input.origin !== null && typeof input.origin === 'object'
          ? JSON.stringify(input.origin)
          : undefined;
    const publicReturn = typeof input.publicReturn === 'string' ? input.publicReturn : undefined;
    const property = typeof input.property === 'string' && input.property.length <= 256 ? input.property : undefined;
    const statement =
      typeof input.statement === 'string' && input.statement.length <= 128 ? input.statement : undefined;
    const hasExact = input.reviewProperty !== undefined || input.candidate !== undefined || input.context !== undefined;
    const reviewProperty =
      typeof input.reviewProperty === 'string' && input.reviewProperty.length > 0 && input.reviewProperty.length <= 256
        ? input.reviewProperty
        : undefined;
    const candidate = typeof input.candidate === 'string' && uuid.test(input.candidate) ? input.candidate : undefined;
    const context =
      input.context === undefined
        ? candidateContext
        : typeof input.context === 'string' && uuid.test(input.context)
          ? input.context
          : undefined;
    const validExact = !!reviewProperty && !!candidate && !!context && !property && !statement;
    const openingEstimate =
      typeof input.openingEstimate === 'string' &&
      uuid.test(input.openingEstimate) &&
      property &&
      !statement &&
      !hasExact &&
      input.origin === undefined &&
      input.publicReturn === undefined &&
      input.returnTo === undefined
        ? input.openingEstimate
        : undefined;
    const reply = replyReference(input.reply);
    const invalidField =
      (input.reply !== undefined && (!reply || Object.keys(input).some((key) => key !== 'reply'))) ||
      (input.openingEstimate !== undefined && !openingEstimate) ||
      (input.property !== undefined && !property) ||
      (input.statement !== undefined && (!statement || !uuid.test(statement) || !property));
    return {
      origin,
      reply,
      publicReturn,
      openingEstimate,
      property,
      statement,
      reviewProperty: validExact ? reviewProperty : undefined,
      candidate: validExact ? candidate : undefined,
      context: validExact ? context : undefined,
      returnTo:
        input.returnTo === 'queue' || input.returnTo === 'changes' || input.returnTo === 'sources'
          ? input.returnTo
          : input.returnTo === undefined
            ? undefined
            : (subjectGraphVisitReturn(input.returnTo, getLocale()) ?? '!'),
      ...(invalidField || (hasExact && !validExact) ? { reviewInvalid: true } : {}),
    };
  },
  loaderDeps: ({ search }) => ({
    origin: search.origin,
    reply: search.reply,
    publicReturn: search.publicReturn,
    openingEstimate: search.openingEstimate,
    returnTo: search.returnTo,
    property: search.property,
    statement: search.statement,
    reviewProperty: search.reviewProperty,
    candidate: search.candidate,
    context: search.context,
    reviewInvalid: search.reviewInvalid,
  }),
  loader: async ({ params, location }) => {
    const locale = getLocale();
    const search = keepSearch('', location.searchStr, location.hash);
    const path = `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(params.id)}/${encodeURIComponent(params.slug)}/edit`;
    const searchFits = factsCorrectionIntentFits(`${path}${search}`, locale);
    const canonical = await canonicalEditor({ data: { ...params, locale, search: searchFits ? search : '?origin=!' } });
    return {
      ...canonical,
      visit: searchFits ? parseFactsPublicVisit(search, params.id, locale, path) : { kind: 'invalid' as const },
    };
  },
  head: () => ({ meta: [{ title: m.facts_title() }, { name: 'robots', content: 'noindex' }] }),
  component: candidateSession(CorrectionRoute),
});

function CorrectionRoute(): ReactElement {
  const queryClient = useQueryClient();
  const { id, label, typeId, summary, visit } = Route.useLoaderData();
  const searchStr = useLocation({ select: (location) => location.searchStr });
  const { slug } = Route.useParams();
  const { reply, openingEstimate, property, statement, reviewProperty, candidate, context, returnTo, reviewInvalid } =
    Route.useSearch();
  const locale = getLocale();
  const visitIdentity =
    visit.kind === 'origin'
      ? JSON.stringify(['origin', visit.origin])
      : visit.kind === 'fresh' || visit.kind === 'graph'
        ? JSON.stringify([visit.kind, visit.returnHref])
        : visit.kind;
  const unsupportedVisit = factsPublicVisitUnsupported(visit);
  const generalSubjectHref = `${subjectHref({ id, label }, locale).href}#connections`;
  const freshGlobalHref =
    visit.kind === 'origin'
      ? factsGlobalVisitHref(`${subjectHref({ id, label }, locale).href}/edit`, id, locale, visit.origin.returnHref)
      : undefined;
  const visitKey = JSON.stringify([
    id,
    locale,
    visitIdentity,
    reply,
    reviewInvalid,
    openingEstimate,
    property,
    statement,
    reviewProperty,
    candidate,
    context,
    returnTo,
  ]);
  const candidateWork = useCandidateWork(visitKey);
  const editorWork = useCatalogueLifetime(visitKey);
  const { state, subject: reader } = useSession();
  const queueSource = useMemo(() => providerSessionSource(queryClient), [queryClient]);
  const admission = useSyncExternalStore(queueSource.subscribe, queueSource.snapshot, () => null);
  const candidateLease = useMemo(
    () => (state === 'signed-in' && reader ? captureCandidateSession(queryClient, reader) : undefined),
    [queryClient, reader, state],
  );
  const providerReturn =
    returnTo === 'queue' && admission && reviewProperty && candidate && context
      ? providerQueueReturnForReview(queueSource, admission, {
          subject: id,
          property: reviewProperty,
          candidate,
          context,
        })
      : undefined;
  const changesReturn =
    returnTo === 'changes' && candidateLease && reviewProperty && candidate && context
      ? subjectChangesReturnForReview(
          { subject: id, property: reviewProperty, candidate, context },
          candidateLease.reader,
          locale,
        )
      : undefined;
  const correctionReturn =
    returnTo === 'changes' && !reviewProperty && !statement && candidateLease
      ? subjectChangesReturnForCorrection(
          property
            ? { kind: 'property', subject: id, property, context: candidateContext }
            : { kind: 'subject', subject: id },
          candidateLease.reader,
          locale,
        )
      : undefined;
  const returnHref = providerReturn ? '/imports/review' : (changesReturn?.href ?? correctionReturn?.href);
  const returnUnavailable =
    (returnTo === 'queue' && !providerReturn) || (returnTo === 'changes' && !changesReturn && !correctionReturn);
  const publicVisitReturn =
    visit.kind === 'origin' || visit.kind === 'graph' ? (
      <p className="px-6 pt-4">
        <FactsPublicReturnLink
          href={visit.kind === 'origin' ? visit.origin.returnHref : visit.returnHref}
          locale={locale}
        />
      </p>
    ) : visit.kind === 'fresh' ? (
      <div className="px-6 pt-4">
        <FactsPublicVisitNotice state="fresh" returnHref={visit.returnHref} locale={locale} />
      </div>
    ) : null;
  const correctionReturnLink =
    returnTo === 'changes' && !reviewProperty ? (
      returnHref ? (
        <p className="px-6 pt-4">
          <Link
            className="text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            to={returnHref as never}
          >
            {m.changes_return_to_changes()}
          </Link>
        </p>
      ) : (
        <p role="status" className="px-6 pt-4">
          {m.changes_return_unavailable()}
        </p>
      )
    ) : null;
  const guest = state === 'signed-out';
  const readReports =
    state === 'signed-in' && reader
      ? async (signal: AbortSignal) => {
          if (!editorWork.live()) return { kind: 'denied' } as const;
          const result = await loadSourceUpdates({
            data: { id, locale, expectedReader: reader },
            headers: csrfHeaders(),
            signal,
          });
          return editorWork.live() ? result : ({ kind: 'denied' } as const);
        }
      : undefined;
  const read = async () => {
    if (guest)
      return readPublicCorrection({
        data: {
          id,
          ...(property !== undefined ? { property } : {}),
          ...(statement !== undefined ? { statement } : {}),
        },
      });

    if (!candidateWork.live() || !editorWork.live()) return { ok: false, reason: 'denied' } as const;
    const result = await readCorrection({
      data: editorRequest({ id, property, statement }, editorWork),
      headers: csrfHeaders(),
    });
    return editorWork.live() ? result : ({ ok: false, reason: 'denied' } as const);
  };
  const query = useQuery({
    queryKey: [
      'statement-editor',
      id,
      property,
      statement,
      locale,
      state,
      candidateWork.generation,
      editorWork.generation,
      ...(openingEstimate ? [openingEstimate] : []),
    ],
    queryFn: read,
    enabled:
      (state === 'signed-in' || (guest && !reviewProperty)) &&
      !reviewInvalid &&
      visit.kind !== 'invalid' &&
      !unsupportedVisit,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (unsupportedVisit && visit.kind === 'origin')
    return (
      <div className="p-6">
        <FactsPublicVisitNotice
          state="unsupported"
          returnHref={visit.origin.returnHref}
          freshHref={freshGlobalHref}
          locale={locale}
        />
      </div>
    );
  if (visit.kind === 'invalid')
    return (
      <div className="p-6">
        <FactsPublicVisitNotice state="invalid" returnHref={generalSubjectHref} locale={locale} />
      </div>
    );
  if (reviewInvalid)
    return (
      <article className="mx-auto w-full max-w-4xl space-y-4 p-4 sm:p-6">
        <SubjectEditHeading
          title={m.facts_title()}
          identity={{ id, typeId, summary, href: subjectHref({ id, label }, locale).href, label }}
        />
        <p role="alert">{m.facts_public_invalid()}</p>
      </article>
    );
  const galleryReturn =
    statement && property === 'rezics:galleryImage'
      ? galleryItemHref(`${subjectHref({ id, label }, locale).href}/gallery`, statement)
      : undefined;
  const sourceReturn =
    statement && returnTo === 'sources' ? (
      <a
        className="inline-flex ui-control items-center px-4 pt-4 text-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-6"
        href={`/${locale}/subjects/${id}/${encodeURIComponent(slug)}/sources#subject-sources-heading`}
      >
        {m.subject_sources()}
      </a>
    ) : null;
  const title = reviewProperty ? m.candidate_review() : statement ? m.correction_title() : m.facts_title();
  let guestReturnTo: string | undefined;
  if (guest || state === 'unavailable') {
    const href = subjectHref({ id, label }, locale).href;
    // Keep only admitted operands on the sign-in round trip.
    const resumeQuery = new URLSearchParams();
    if (reply) resumeQuery.set('reply', replySelector(reply));
    if (property) resumeQuery.set('property', property);
    if (statement) resumeQuery.set('statement', statement);
    if (reviewProperty && candidate && context) {
      resumeQuery.set('reviewProperty', reviewProperty);
      resumeQuery.set('candidate', candidate);
      resumeQuery.set('context', context);
    }
    if (returnTo) resumeQuery.set('returnTo', returnTo);
    const resume = visit.kind === 'legacy' ? (resumeQuery.size ? `?${resumeQuery}` : '') : searchStr;
    guestReturnTo = `${href}/edit${resume}`;
    if (state === 'unavailable' || reviewProperty) {
      return (
        <article className="mx-auto w-full max-w-4xl space-y-4 p-4 sm:p-6">
          {publicVisitReturn}
          {sourceReturn}
          <SubjectEditHeading title={title} identity={{ id, typeId, summary, href: galleryReturn ?? href, label }}>
            {state === 'unavailable' && <p role="alert">{m.correction_unavailable()}</p>}
          </SubjectEditHeading>
          {reviewProperty ? (
            <CandidateReviewEntry locale={locale} signInTo={guestReturnTo} />
          ) : (
            <CorrectionEntry returnTo={guestReturnTo} label={title} />
          )}
        </article>
      );
    }
  }
  function guestFieldTarget(field: string, source: string | null) {
    // A scoped public visit is atomic. Never drop its realm, return address or explicit fresh read.
    if (visit.kind !== 'legacy' || returnTo || reply) return guestReturnTo!;
    const fields = new URLSearchParams({ property: field });
    if (source) fields.set('statement', source);
    return `${subjectHref({ id, label }, locale).href}/edit?${fields}`;
  }
  if (query.isError)
    return (
      <div className="mx-auto max-w-4xl space-y-3 p-6">
        {publicVisitReturn}
        {sourceReturn}
        {correctionReturnLink}
        <SubjectEditHeading
          title={title}
          identity={{ id, typeId, summary, href: galleryReturn ?? subjectHref({ id, label }, locale).href, label }}
        />
        {reviewProperty && returnHref && (
          <Link className="inline-flex ui-control items-center underline" to={returnHref as never}>
            {returnTo === 'queue' ? m.prq_return_to_queue() : m.changes_return_to_changes()}
          </Link>
        )}
        <EditorFailure reason="unavailable" locale={locale} />
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          onClick={() => (guest || candidateWork.live()) && void query.refetch()}
        >
          {m.subject_view_retry()}
        </Button>
      </div>
    );
  if (!query.data)
    return (
      <div className="space-y-3 p-6">
        {publicVisitReturn}
        <p role="status">{m.candidate_loading()}</p>
      </div>
    );
  if (!statement) {
    const initial = query.data;
    const editor = (countSuggestion?: CountSuggestion) => (
      <div className="mx-auto w-full min-w-0 max-w-4xl">
        {publicVisitReturn}
        {correctionReturnLink}
        <SubjectFacts
          countSuggestion={countSuggestion}
          replySource={reply && (guest || reader) ? { ...reply, reader: reader ?? null } : undefined}
          key={JSON.stringify([visitKey, state, reply && reader])}
          guestTarget={guest ? guestFieldTarget : undefined}
          onlyProperty={property}
          initial={initial}
          locale={locale}
          transport={{
            read,
            readReports,
            propose: (data) => submitFactCorrection({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
          }}
          readRepairAuthority={(address, work) =>
            rereadOwnContribution({ data: editorRequest(address, work), headers: csrfHeaders() })
          }
          initialReview={
            reviewProperty && candidate && context
              ? {
                  property: reviewProperty,
                  candidate,
                  context,
                  ...(returnHref ? { returnHref } : {}),
                  ...(returnHref
                    ? { returnLabel: returnTo === 'queue' ? m.prq_return_to_queue() : m.changes_return_to_changes() }
                    : {}),
                  ...(returnTo ? { returnUnavailable } : {}),
                }
              : undefined
          }
          review={(_property, initialSession, reviewContext) => {
            const exactContext = reviewContext ?? candidateContext;
            return {
              read: async (field, cursor, session = initialSession, work) => {
                if (!work?.live()) return { ok: false, reason: 'denied' };
                const result =
                  exactContext === candidateContext
                    ? await readSubjectCandidates({
                        data: { expectedReader: work.reader, id, property: field, cursor, session },
                        headers: csrfHeaders(),
                      })
                    : await readSubjectContext({
                        data: {
                          expectedReader: work.reader,
                          id,
                          context: exactContext,
                          property: field,
                          cursor,
                          session,
                        },
                        headers: csrfHeaders(),
                      });
                return result;
              },
              confirm: async (command, work) => {
                if (!work?.live()) return { ok: false, reason: 'denied' };
                const result =
                  exactContext === candidateContext
                    ? await confirmSubjectCandidate({ data: command, headers: csrfHeaders() })
                    : await confirmSubjectContext({
                        data: { ...command, context: exactContext },
                        headers: csrfHeaders(),
                      });
                return result;
              },
            };
          }}
        />
      </div>
    );
    if (!openingEstimate || !initial.ok) return editor();
    return (
      <OpeningCountReview
        key={visitKey}
        selection={openingEstimate}
        subjectUrl={subjectHref({ id, label }, locale).href}
        id={id}
        type={typeId}
        property={property}
        reader={candidateLease?.reader}
        locale={locale}
        read={initial}
      >
        {editor}
      </OpeningCountReview>
    );
  }
  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl">
      {publicVisitReturn}
      {correctionReturnLink}
      {sourceReturn}
      <StatementEditor
        galleryReturn={galleryReturn ? { id, typeId, summary, href: galleryReturn, label } : undefined}
        sourceReturn={
          sourceReturn && (
            <Link
              className="inline-flex ui-control items-center text-sm font-medium underline underline-offset-4"
              to="/subjects/$id/$slug/sources"
              params={{ id, slug }}
              hash="subject-sources-heading"
            >
              {m.source_observation_back()}
            </Link>
          )
        }
        key={JSON.stringify([visitKey, state])}
        guestReturnTo={guestReturnTo}
        initial={query.data}
        locale={locale}
        transport={{
          read,
          readReports,
          propose: (data) => submitCorrection({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
        }}
        lifecycle={{
          change: (data) => changeOwnContribution({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
          read: (data) => rereadOwnContribution({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
        }}
        onLifecycleClear={async () => {
          if (!editorWork.live()) return;
          // Cancel in-flight reads before dropping cached subject/candidate payloads.
          await queryClient.cancelQueries({ predicate: (query) => query.queryKey.includes(id) });
          if (!editorWork.live()) return;
          queryClient.setQueriesData(
            { predicate: (query) => query.queryKey.includes(id) && query.queryKey[0] === 'statement-editor' },
            { ok: false, reason: 'unavailable' },
          );
          queryClient.removeQueries({
            predicate: (query) => query.queryKey.includes(id) && query.queryKey[0] !== 'statement-editor',
          });
        }}
        review={(initialSession) => {
          return {
            read: async (field, cursor, session = initialSession, work) => {
              if (!work?.live()) return { ok: false, reason: 'denied' };
              const result = await readCorrectionReview({
                data: { expectedReader: work.reader, id, property: field, cursor, session },
                headers: csrfHeaders(),
              });
              return result;
            },
            confirm: async (command, work) => {
              if (!work?.live()) return { ok: false, reason: 'denied' };
              const result = await confirmCorrection({ data: command, headers: csrfHeaders() });
              return result;
            },
          };
        }}
      />
    </div>
  );
}
