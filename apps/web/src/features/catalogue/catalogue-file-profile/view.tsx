import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageTrail } from '../../../search/visited-pages';
import { CorrectionSubject } from '../correction-subject';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ProfileTask } from '../specialist-profile';
import { specialistHeading, specialistPage } from '../specialist-layout';
import { FileMetadata } from './metadata';
import { spoilerLevel } from '../../pages/shared';
import { SpoilerBlur } from '../../pages/values';
import { CatalogueCurrentReading, catalogueEditor, useEditorLifetime } from '../editor-lifetime';
import { cn } from '@rezics/ui/utils';
import { useCatalogueLifetime } from '../../../subject/candidate-lifetime';
import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { pickText } from '@rezics/composition';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ListRow, ListRowControl, ListRowLink } from '@rezics/ui/list-row';
import type { EntityPickerSearch } from '@rezics/ui/entity-picker';
import { ViewHeading } from '../../pages/view-heading';
import { OverviewSection } from '../../pages/overview-section';
import { SourceRecordList } from '../source-record-list';
import { RelatedCatalogueStreamPicker } from '../related-catalogue-stream-picker';
import { subjectHref } from '../../../subject/subject-href';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import {
  catalogueFileCorrectionHref,
  catalogueFileDestinationHref,
  catalogueFileSourceId,
  catalogueFileSourceReturnHref,
} from '../catalogue-file-reader/navigation';
import type { CandidateTransport } from '../../../subject/candidates';
import {
  relationDraft,
  validRelationSlot,
  type RelationSlot,
  type RelationTransport,
} from '../../../subject/relation-candidates';
import { m } from '../../../paraglide/messages.js';
import { EditorFailure } from '../statement-editor-view';
import { RelationEditor } from '../relation-editor';
import { SubjectFacts } from '../subject-facts-view';
import type { FactsTransport } from '../subject-facts';
import { useConsentFocus } from '../statement-consent-focus';
import { SubjectChangesLink } from '../subject-changes-link';
import { CatalogueNavigationDecision } from '../catalogue-navigation-decision';
import { useCatalogueEditorNavigation } from '../publication-editor-navigation';
import { codecProperty, fileScalarFields, fileAssociationTarget, relatedTarget, type FileStream } from './model';
import { type CatalogueFileRead, type FileRow } from './read';
import {
  admittedCatalogueFileSelection,
  catalogueFileCorrectionOriginExpired,
  type CatalogueFileCorrectionOrigin,
} from './origin';

export type CatalogueFileTransport = {
  read: (stream?: string, cursor?: string, detail?: string, session?: string) => Promise<CatalogueFileRead>;
  facts: FactsTransport;
  relation: (holder: string) => RelationTransport;
  review: (property: string, session?: string) => CandidateTransport;
};

const actionClass = 'ui-control justify-start text-start';
function relationSlot(row: FileRow, stream: FileStream): RelationSlot | undefined {
  if (!row.statement) return;
  const statement = relationDraft(row.statement);
  const target = relatedTarget(row.statement);
  const external = statement.qualifiers.find((part) => part.property.id === 'schema:sameAs');
  const slot: RelationSlot = {
    property: stream.property,
    ...(target
      ? { target }
      : statement.value.type === 'somevalue' &&
          external?.value.type === 'value' &&
          typeof external.value.content === 'string'
        ? { sameAs: external.value.content }
        : {}),
  };
  return validRelationSlot(slot) ? slot : undefined;
}

function companionHref(
  kind: FileStream['kind'],
  id: string,
  label: string,
  locale: string,
  source: string,
  sourceHref: string,
) {
  const base = subjectHref({ id, label }, locale).href;
  if (kind === 'episode') return catalogueFileDestinationHref(base, source, locale);
  if (kind === 'release') return withSubjectVisitReturn(`${base}/release`, sourceHref, locale);
  return catalogueFileCorrectionHref(`${base}/file`, source, locale);
}

export const CatalogueFileProfilePage = catalogueEditor(CatalogueFileProfileLive);

function CatalogueFileProfileLive({
  id,
  locale,
  transport,
  search,
  initialReview,
  returnSourceId,
  returnHref,
  origin,
  originInvalid = false,
  restartWithoutOrigin = false,
}: {
  id: string;
  locale: string;
  transport: CatalogueFileTransport;
  search: EntityPickerSearch;
  initialReview?: { property: string; candidate: string } | undefined;
  returnSourceId?: string | undefined;
  returnHref?: string | undefined;
  origin?: CatalogueFileCorrectionOrigin | undefined;
  originInvalid?: boolean | undefined;
  restartWithoutOrigin?: boolean | undefined;
}) {
  const headingId = useId();
  const lifetime = useEditorLifetime();
  const o = { locale: locale as never };
  const query = useQuery({
    queryKey: [...['catalogue-file-profile', id, locale], lifetime.generation],
    queryFn: () => transport.read(),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [page, setPage] = useState<Extract<CatalogueFileRead, { ok: true }>>();
  const [unavailable, setUnavailable] = useState(false);
  const [failure, setFailure] = useState<Extract<CatalogueFileRead, { ok: false }>>();
  const [busy, setBusy] = useState(false);
  useLoadingFeedback(busy);
  const [acknowledgedRefresh, setAcknowledgedRefresh] = useState(false);
  const [draft, setDraft] = useState<{
    holder: string;
    slot: RelationSlot;
    statement: ReturnType<typeof relationDraft>;
    session?: string;
  }>();
  const session = useRef<string | undefined>(undefined);
  const cursor = useRef<string | undefined>(undefined);
  const trail = useRef<PageTrail>(startTrail(undefined));
  const streamKey = useRef<string | undefined>(undefined);
  const detailId = useRef<string | undefined>(undefined);
  const [detailRow, setDetailRow] = useState<string>();
  const sliceRevision = useRef(0);
  const running = useRef(false);
  const readSequence = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const editOpener = useRef<HTMLButtonElement | null>(null);
  const focusEditor = useRef(false);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    if (draft || !restoreFocus.current) return;
    restoreFocus.current = false;
    const trigger = editOpener.current;
    (trigger?.isConnected && !trigger.disabled ? trigger : sliceStatus.current)?.focus();
    editOpener.current = null;
  }, [draft]);
  const readFailure = useRef<HTMLParagraphElement>(null);
  const sliceStatus = useRef<HTMLParagraphElement>(null);
  const readFocus = useConsentFocus();
  const slice = useCatalogueLifetime(
    JSON.stringify([streamKey.current, cursor.current, detailId.current, sliceRevision.current]),
    lifetime,
  );
  const read = page ?? (query.data?.ok ? query.data : undefined);
  const error = failure ?? (!page && query.data && !query.data.ok ? query.data : undefined);
  const readable = !!read && !error && !query.isFetching;
  const blocker = useCatalogueEditorNavigation(() => !!draft);
  async function load(
    next?: {
      stream?: string | undefined;
      cursor?: string | undefined;
      detail?: string | undefined;
      row?: string | undefined;
    },
    event?: Pick<MouseEvent<HTMLButtonElement>, 'currentTarget' | 'detail'>,
  ) {
    if (!slice.active() || running.current) return;
    readFocus.cancel();
    const key = next?.stream ?? streamKey.current ?? read?.stream?.key;
    const continuation = next && 'cursor' in next ? next.cursor : cursor.current;
    const selected = next && 'detail' in next ? next.detail : detailId.current;
    if (key !== streamKey.current || continuation !== cursor.current || selected !== detailId.current) {
      slice.retire();
      sliceRevision.current++;
    }
    const sequence = ++readSequence.current;
    const revision = sliceRevision.current;
    const opener = event?.currentTarget;
    let complete = false;
    let outcome: 'slice' | 'failure' = 'slice';
    readFocus.begin(
      event,
      () => lifetime.active() && readSequence.current === sequence && sliceRevision.current === revision,
      () => {
        const survives =
          opener?.isConnected && !opener.disabled && !opener.closest('[hidden], [inert], [aria-hidden="true"]');
        if (survives) return opener;
        const boundary = outcome === 'slice' ? sliceStatus.current : (readFailure.current ?? heading.current);
        return boundary?.closest('[hidden]') ? null : boundary;
      },
      () => complete,
    );
    const optional = readable && !!next && Object.keys(next).length > 0;
    setUnavailable(false);
    running.current = true;
    setBusy(true);
    try {
      const value = await transport.read(key, continuation, selected, session.current);
      if (!lifetime.active()) return;
      if (!value.ok) {
        outcome = 'failure';
        if (optional && value.reason === 'unavailable') setUnavailable(true);
        else setFailure(value);
        return;
      }
      setPage(value);
      setAcknowledgedRefresh(false);
      session.current = value.session ?? session.current;
      trail.current =
        continuation && value.stream?.key === streamKey.current
          ? advanceTrail(
              trail.current,
              cursor.current,
              continuation,
              trail.current.prior.includes(continuation) ? 'previous' : 'next',
            )
          : startTrail(continuation);
      streamKey.current = value.stream?.key;
      cursor.current = continuation;
      detailId.current = selected;
      if (next && 'detail' in next) setDetailRow(next.row);
      setFailure(undefined);
    } catch {
      if (!lifetime.active()) return;
      outcome = 'failure';
      if (optional) setUnavailable(true);
      else setFailure({ ok: false, reason: 'unavailable' });
    } finally {
      if (!lifetime.active()) return;
      complete = true;
      running.current = false;
      setBusy(false);
    }
  }
  async function refreshAcknowledged<T extends { ok: boolean }>(operation: () => Promise<T>): Promise<T> {
    const result = await operation();
    if (result.ok) {
      setAcknowledgedRefresh(true);
      await load();
    }
    return result;
  }
  useLayoutEffect(() => {
    if (query.data?.ok && !page) {
      setPage(query.data);
      streamKey.current = query.data.stream?.key;
      session.current = query.data.session;
    }
  }, [query.data, page]);
  const title = pickText(read?.public.subject.labels ?? {}, locale);
  const href = subjectHref({ id, label: title.text }, locale).href;
  const sourceId = catalogueFileSourceId(returnSourceId);
  const sourceReturnHref = returnHref ?? (sourceId ? catalogueFileSourceReturnHref(sourceId, locale) : undefined);
  const expiredOrigin = !!(readable && read && origin && catalogueFileCorrectionOriginExpired(read, origin));
  const originReview = readable && read && origin ? admittedCatalogueFileSelection(read, origin) : undefined;
  const activeReview = origin ? originReview : readable ? initialReview : undefined;
  const codec = read ? codecProperty(read.release, read.public.subject.type) : undefined;
  const codecEnum = (() => {
    const schema = codec ? read?.release.properties[codec]?.value : undefined;
    if (!schema || typeof schema !== 'object' || !('enum' in schema) || !Array.isArray(schema.enum)) return;
    const values = schema.enum.filter((item): item is string => typeof item === 'string');
    return values.length ? values : undefined;
  })();
  const unknownCodec = codec
    ? (read?.public.subject.statements[codec] ?? []).some((statement) => {
        if (statement.value.type !== 'value' || typeof statement.value.content !== 'string') return false;
        return codecEnum ? !codecEnum.includes(statement.value.content) : false;
      })
    : false;
  const type = pickText(read?.release.types[read.public.subject.type]?.labels ?? {}, locale);
  const detail = read?.detail?.subject;
  const detailTitle = pickText(detail?.labels ?? {}, locale);
  return (
    <section className={specialistPage} data-slot="catalogue-file-profile" aria-busy={busy}>
      {sourceReturnHref ? (
        <p>
          <a href={sourceReturnHref} className={cn(buttonVariants({ variant: 'outline' }), actionClass)}>
            {m.catalogue_file_reader_return({}, o)}
          </a>
        </p>
      ) : null}
      {acknowledgedRefresh && !readable && <p role="status">{m.catalogue_file_correction_refresh_failed({}, o)}</p>}
      {(originInvalid || restartWithoutOrigin || expiredOrigin) && (
        <p role="status" data-slot="catalogue-file-correction-restart">
          {originInvalid
            ? m.catalogue_file_correction_origin_invalid({}, o)
            : expiredOrigin
              ? m.catalogue_file_correction_origin_expired({}, o)
              : m.catalogue_file_correction_origin_missing({}, o)}
        </p>
      )}
      {!readable && (
        <div className="flex min-w-0 flex-col items-start gap-4">
          <ViewHeading label={m.catalogue_file_title({}, o)} headingClassName="font-sans" headingRef={heading} />
          {query.isError || error?.reason === 'unavailable' ? (
            <EditorFailure reason="unavailable" locale={locale} />
          ) : error ? (
            <p ref={readFailure} tabIndex={-1} role="status">
              {origin && error.reason === 'stale'
                ? m.catalogue_file_correction_origin_expired({}, o)
                : error.reason === 'invalid'
                  ? m.catalogue_file_not_file({}, o)
                  : m.catalogue_file_episode_concealed({}, o)}
            </p>
          ) : (
            <p role="status">{m.candidate_loading({}, o)}</p>
          )}
          {!query.isPending && (
            <Button
              type="button"
              disabled={busy}
              variant="outline"
              className={actionClass}
              onClick={(event) => void load({ cursor: undefined, detail: undefined }, event)}
            >
              {m.release_fidelity_reload({}, o)}
            </Button>
          )}
        </div>
      )}
      {read && (
        <CatalogueCurrentReading visible={readable} ready={readable} revision={`${lifetime.generation}:${read.digest}`}>
          <div hidden={!readable} className="min-w-0 space-y-6">
            {readable && (
              <header className="min-w-0 space-y-3">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <ViewHeading
                    label={read.profile === 'group' ? m.catalogue_file_group({}, o) : m.catalogue_file_title({}, o)}
                    headingClassName={specialistHeading}
                    headingRef={heading}
                    headingTabIndex={-1}
                  />
                  <nav className="flex min-w-0 flex-wrap items-center gap-2" data-slot="catalogue-file-return">
                    {read.profile !== 'unreleased' && <SubjectChangesLink id={id} title={title.text} locale={locale} />}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="ui-control-sm justify-start text-start"
                      disabled={busy}
                      onClick={(event) => void load({}, event)}
                    >
                      {m.release_fidelity_reload({}, o)}
                    </Button>
                  </nav>
                </div>
                <CorrectionSubject
                  heading="h2"
                  identity={{
                    id: read.public.subject.id,
                    href,
                    summary: read.public.summary,
                    typeId: read.public.subject.type,
                    type: type.text,
                    typeLang: type.lang ?? undefined,
                    label: title.text || m.subject_value_unlabelled({}, o),
                    lang: title.lang ?? undefined,
                  }}
                />
                <p className="max-w-prose text-sm text-muted-foreground" data-slot="catalogue-file-disclaimer">
                  {m.catalogue_file_disclaimer({}, o)}
                </p>
                {read.profile === 'unreleased' && (
                  <p role="status" data-slot="catalogue-file-unreleased">
                    {m.catalogue_file_unreleased({}, o)}
                  </p>
                )}
              </header>
            )}
            {read.profile !== 'unreleased' && (
              <>
                <ProfileTask
                  visible={readable}
                  expanded={!!activeReview}
                  label={m.release_fidelity_current_edit({}, o)}
                >
                  <SubjectFacts
                    initial={{ ok: true, public: read.public, release: read.release, source: null }}
                    locale={locale}
                    transport={{
                      ...transport.facts,
                      propose: (...args: Parameters<typeof transport.facts.propose>) =>
                        refreshAcknowledged(() => transport.facts.propose(...args)),
                    }}
                    review={(property, currentSession) => {
                      const current = transport.review(property, currentSession);
                      return {
                        ...current,
                        confirm: (...args: Parameters<typeof current.confirm>) =>
                          refreshAcknowledged(() => current.confirm(...args)),
                      };
                    }}
                    initialReview={activeReview}
                    embedded
                    profile={{
                      properties: (current) => fileScalarFields(current.release, current.public.subject.type),
                      title: m.release_fidelity_current_edit({}, o),
                      intro: m.release_fidelity_correction_review({}, o),
                      empty: m.catalogue_file_empty({}, o),
                      path: 'file',
                    }}
                  />
                </ProfileTask>
                {readable && (
                  <>
                    <FileMetadata read={read} locale={locale} />
                    {unknownCodec && (
                      <p role="status" data-slot="catalogue-file-unknown-codec">
                        {m.catalogue_file_unknown_codec({}, o)}
                      </p>
                    )}
                    <section
                      className="min-w-0 space-y-3"
                      data-slot="catalogue-file-related"
                      aria-busy={busy}
                      aria-labelledby={`${headingId}-stream-title`}
                    >
                      <h2
                        id={`${headingId}-stream-title`}
                        className={read.streams.length > 1 ? 'sr-only' : 'text-lg font-semibold'}
                      >
                        {m.catalogue_file_related({}, o)}
                      </h2>
                      {read.streams.length > 1 && (
                        <RelatedCatalogueStreamPicker
                          id={`${headingId}-stream`}
                          label={m.catalogue_file_related({}, o)}
                          streams={read.streams}
                          selected={read.stream?.key}
                          disabled={busy}
                          onSelect={(stream) => {
                            if (stream && stream !== read.stream?.key)
                              void load({ stream, cursor: undefined, detail: undefined });
                          }}
                        />
                      )}
                      <p
                        ref={sliceStatus}
                        tabIndex={-1}
                        role="status"
                        className={read.streams.length > 1 && !busy ? 'sr-only' : 'text-sm text-muted-foreground'}
                      >
                        {busy ? m.candidate_loading({}, o) : read.stream?.label.text}
                      </p>
                      {unavailable && (
                        <p ref={readFailure} tabIndex={-1} role="alert">
                          {m.release_fidelity_related_unavailable({}, o)}
                        </p>
                      )}
                      {!read.rows.length && <p>{m.catalogue_file_empty({}, o)}</p>}
                      <ul className="min-w-0 space-y-1">
                        {read.rows.map((row) => {
                          const target = fileAssociationTarget(read.release, id, read.stream, row);
                          const label = row.summary?.label;
                          const destination =
                            target && read.stream && label
                              ? companionHref(read.stream.kind, target, label.value, locale, id, href)
                              : undefined;
                          const slot = target && read.stream ? relationSlot(row, read.stream) : undefined;
                          const selected = !!target && target === detailId.current && detailRow === row.statementId;
                          const content =
                            target && destination && label ? (
                              <>
                                <ListRow as="div" className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 py-1">
                                  <ListRowLink href={destination} lang={label.language}>
                                    {label.value}
                                  </ListRowLink>
                                  <span
                                    lang={label.language}
                                    aria-hidden="true"
                                    className="min-w-0 basis-full font-medium sm:flex-1"
                                  >
                                    {label.value}
                                  </span>
                                  <ListRowControl className="grid w-full min-w-0 justify-items-start gap-2">
                                    {slot && row.statement && (
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="ui-control-sm justify-start text-start"
                                        disabled={busy || !!draft}
                                        onClick={(event) => {
                                          if (running.current || draft || !slice.active() || !row.statement) return;
                                          editOpener.current = event.currentTarget;
                                          focusEditor.current = event.detail === 0;
                                          setDraft({
                                            holder: row.holder,
                                            slot,
                                            statement: relationDraft(row.statement),
                                            ...(read.session ? { session: read.session } : {}),
                                          });
                                        }}
                                      >
                                        {m.correction_title({}, o)}
                                      </Button>
                                    )}
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="ui-control-sm w-full justify-start text-start"
                                      disabled={busy}
                                      aria-expanded={selected}
                                      onClick={(event) => {
                                        if (selected) {
                                          setDetailRow(undefined);
                                          detailId.current = undefined;
                                        } else void load({ detail: target, row: row.statementId }, event);
                                      }}
                                    >
                                      {selected
                                        ? m.catalogue_file_inspection_close({}, o)
                                        : m.release_fidelity_select_detail({}, o)}
                                    </Button>
                                  </ListRowControl>
                                </ListRow>
                                {selected &&
                                  (detail && detail.id === target ? (
                                    <div
                                      className="mt-3 min-w-0 space-y-1 border-s-2 border-primary ps-4"
                                      data-slot="catalogue-file-detail"
                                    >
                                      <p lang={detailTitle.lang ?? undefined} className="font-semibold">
                                        {detailTitle.text || m.subject_value_unlabelled({}, o)}
                                      </p>
                                      <p className="text-sm text-muted-foreground">
                                        {pickText(read.release.types[detail.type]?.labels ?? {}, locale).text}
                                      </p>
                                      <p>{pickText(detail.descriptions ?? {}, locale).text}</p>
                                    </div>
                                  ) : (
                                    <p role="status">{m.release_fidelity_detail_unavailable({}, o)}</p>
                                  ))}
                              </>
                            ) : (
                              <p className="text-sm text-muted-foreground">
                                {row.readability === 'concealed'
                                  ? m.catalogue_file_episode_concealed({}, o)
                                  : row.historical
                                    ? m.release_fidelity_historical({}, o)
                                    : m.release_fidelity_related_unreadable({}, o)}
                              </p>
                            );
                          return (
                            <li key={`${row.holder}:${row.statementId}`} className="min-w-0 py-3">
                              {row.statement && spoilerLevel(row.statement) > 0 ? (
                                <SpoilerBlur
                                  defer
                                  label={m.subject_spoiler_show({}, o)}
                                  hideLabel={m.subject_spoiler_hide({}, o)}
                                >
                                  {content}
                                </SpoilerBlur>
                              ) : (
                                content
                              )}
                            </li>
                          );
                        })}
                      </ul>
                      <VisitedPageNavigation
                        section={m.catalogue_file_title({}, o)}
                        locale={locale}
                        current={cursor.current}
                        trail={trail.current}
                        offered={read.next}
                        busy={busy}
                        onSelect={(cursor, _action, trigger, keyboard) =>
                          void load({ cursor, detail: undefined }, { currentTarget: trigger, detail: keyboard ? 0 : 1 })
                        }
                      />
                    </section>
                  </>
                )}
                {draft && (
                  <RelationEditor
                    embedded
                    onOpeningFocus={(target) => {
                      if (!focusEditor.current) return;
                      focusEditor.current = false;
                      const active = target.ownerDocument.activeElement;
                      if (active === editOpener.current || active === target.ownerDocument.body) target.focus();
                    }}
                    onClose={() => {
                      restoreFocus.current = true;
                      setDraft(undefined);
                    }}
                    id={draft.holder}
                    locale={locale}
                    search={search}
                    transport={(() => {
                      const current = transport.relation(draft.holder);
                      return {
                        ...current,
                        propose: (...args: Parameters<typeof current.propose>) =>
                          refreshAcknowledged(() => current.propose(...args)),
                        confirm: (...args: Parameters<typeof current.confirm>) =>
                          refreshAcknowledged(() => current.confirm(...args)),
                      };
                    })()}
                    composition={{
                      statement: draft.statement,
                      slot: draft.slot,
                      positionEditable: false,
                      ...(draft.session ? { session: draft.session } : {}),
                    }}
                  />
                )}
                <CatalogueNavigationDecision
                  open={blocker.status === 'blocked'}
                  locale={locale}
                  title={m.catalogue_file_title({}, o)}
                  onStay={() => blocker.reset?.()}
                  onLeave={() => blocker.proceed?.()}
                  fallbackFocus={() => heading.current}
                />
                {readable && (
                  <OverviewSection
                    data-slot="catalogue-file-sources"
                    headingId={`${headingId}-sources-title`}
                    title={m.release_fidelity_sources({}, o)}
                    headingClassName="text-lg"
                    className="space-y-2"
                  >
                    <SourceRecordList sources={read.sources} empty={m.sources_no_citations({}, o)} rel="nofollow" />
                  </OverviewSection>
                )}
              </>
            )}
          </div>
        </CatalogueCurrentReading>
      )}
    </section>
  );
}
