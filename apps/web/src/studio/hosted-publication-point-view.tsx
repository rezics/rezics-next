import { ReleaseComparisonView } from './release-comparison-view';
import { bookReleaseCopy } from './book-release-copy';
import { ReferenceMessage } from './version-reference';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { GamebookReleaseError } from './gamebook-release-view';
import { Button } from '@rezics/ui/shadcn/button';
import { OutlineParent, HostedPointPin, HostedPointVersion } from './hosted-draft-point-version-view';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { HistoryOutline } from './hosted-history-view';
import type { HostedOutlineWindow } from './hosted-outline-window';
import {
  matchesPublicChapter,
  publicationPointReplacement,
  publicationPointAncestors,
  publicationPointReady,
  type HostedPublicationPointVisit,
  type PublicationPointAnchor,
} from './hosted-publication-point';
import {
  HostedPublicationPointComparison,
  ReplacementSummary,
  type PublicPinReader,
} from './hosted-publication-point-comparison';
import { releaseSelectionCopy } from './hosted-release-selection-copy';
import { HostedReleaseReaderLink } from './hosted-release-reader-link-action';
import { HostedSourceConsentView, usePointDeparture } from './hosted-source-consent-view';
import './studio.css';

function Anchor({ anchor, empty, locale }: { anchor: PublicationPointAnchor | null; empty: string; locale: Locale }) {
  return anchor ? (
    <span>
      <bdi>{anchor.item.title}</bdi>
      {anchor.item.kind === 'chapter' ? <HostedPointPin item={anchor.item} locale={locale} /> : null}
    </span>
  ) : (
    <span>{empty}</span>
  );
}
function Window({
  visit,
  window,
  publicSnapshot,
  collapse,
  locked,
  locale,
}: {
  visit: HostedPublicationPointVisit;
  window: HostedOutlineWindow;
  publicSnapshot: boolean;
  collapse?: string | undefined;
  locked: boolean;
  locale: Locale;
}) {
  const state = useSyncExternalStore(window.subscribe, window.snapshot, window.snapshot);
  const command = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const options = { locale };
  const outlineId = useId();
  const positions = new Intl.NumberFormat(locale);
  const outline = useRef<HTMLElement>(null);
  function changePage(cursor: string | null) {
    // The paging button disappears during the read. Keep keyboard focus with this outline.
    outline.current?.focus({ preventScroll: true });
    void window.load(cursor);
  }
  const published = command.kind === 'active' && command.phase === 'acknowledged';
  if (published && state.kind === 'failed' && command.readbackError) return null;
  const replacing = command.kind === 'active' && command.operation === 'replace' && !published;
  const matching = replacing && publicSnapshot;
  const items = state.kind === 'ready' ? state.page.items : [];
  const visible = matching ? items.filter((item) => matchesPublicChapter(command, item)) : items;
  const title = published
    ? m.studio_release_frozen_outline({}, options)
    : publicSnapshot
      ? m.studio_point_public_outline({}, options)
      : m.studio_draft_point_outline({}, options);
  const contents = (
    <>
      {!published && !replacing ? <p className="studio-help">{m.studio_draft_point_window_help({}, options)}</p> : null}
      {state.kind === 'loading' ? <p role="status">{m.studio_draft_point_loading({}, options)}</p> : null}
      {state.kind === 'failed' ? (
        <div className="studio-stack" role="alert">
          <p>{m.studio_draft_point_read_failed({}, options)}</p>
          <div className="studio-action-row">
            <Button className="ui-control" type="button" variant="outline" onClick={() => void window.load()}>
              {m.studio_draft_point_retry_read({}, options)}
            </Button>
          </div>
        </div>
      ) : null}
      {state.kind === 'ready' ? (
        <>
          <div className="studio-action-row">
            {state.page.nextCursor !== null ? (
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={locked && !published}
                onClick={() => changePage(state.page.nextCursor)}
              >
                {m.studio_draft_point_next({}, options)}
              </Button>
            ) : null}
            {state.cursor !== null ? (
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={locked && !published}
                onClick={() => changePage(null)}
              >
                {m.studio_draft_point_restart({}, options)}
              </Button>
            ) : null}
          </div>
          {published ? (
            <HistoryOutline page={state.page} title={m.studio_book_history_current_release({}, options)} />
          ) : (
            <>
              {!visible.length ? (
                <p role="status">
                  {matching ? bookReleaseCopy[locale].noMatch : m.studio_draft_point_empty({}, options)}
                </p>
              ) : null}
              <ol className="studio-draft-list">
                {visible.map((item) => (
                  <li key={item.occurrenceId} className="studio-stack">
                    <p>
                      {item.availability === 'available' ? item.title : m.studio_draft_point_unavailable({}, options)}
                    </p>
                    {item.availability === 'available' && item.kind === 'chapter' ? (
                      <HostedPointPin item={item} locale={locale} />
                    ) : null}
                    <p className="studio-help wrap-anywhere" id={`${outlineId}-${item.occurrenceId}`}>
                      {m.studio_draft_point_position({ position: positions.format(item.position) }, options)}
                      {' · '}
                      {m.studio_draft_point_parent({}, options)}:{' '}
                      <OutlineParent page={state.page} parentId={item.parentId} locale={locale} />
                      {' · '}
                      <ResourceIdentifier
                        value={item.occurrenceId}
                        peers={state.page.items.map((entry) => entry.occurrenceId)}
                        label={m.studio_draft_point_occurrence({}, options)}
                        locale={locale}
                      />
                    </p>
                    {item.availability === 'available' && (!replacing || item.kind === 'chapter') ? (
                      <div className="studio-action-row">
                        {!publicSnapshot ? (
                          <Button
                            className="ui-control-sm"
                            size="sm"
                            type="button"
                            variant="outline"
                            disabled={locked}
                            aria-describedby={`${outlineId}-${item.occurrenceId}`}
                            onClick={() => visit.observeDraft(item.occurrenceId)}
                          >
                            {item.kind === 'chapter'
                              ? m.studio_point_select_chapter({ title: item.title }, options)
                              : m.studio_point_review_ancestor({ title: item.title }, options)}
                          </Button>
                        ) : (
                          <>
                            {item.kind === 'part' ? (
                              <>
                                <Button
                                  className="ui-control-sm"
                                  size="sm"
                                  type="button"
                                  variant="outline"
                                  disabled={locked}
                                  onClick={() => visit.observePublic(item.occurrenceId, 'parent')}
                                >
                                  {m.studio_draft_point_use_parent({ title: item.title }, options)}
                                </Button>
                                {command.kind === 'active' &&
                                command.ancestors.some((a) => a.draft.item.occurrenceId === item.occurrenceId) ? (
                                  <Button
                                    className="ui-control-sm"
                                    size="sm"
                                    type="button"
                                    variant="outline"
                                    disabled={locked}
                                    onClick={() => visit.observePublic(item.occurrenceId, 'ancestor')}
                                  >
                                    {m.studio_point_already_public({ title: item.title }, options)}
                                  </Button>
                                ) : null}
                              </>
                            ) : command.kind === 'active' && matchesPublicChapter(command, item) ? (
                              <Button
                                className="ui-control-sm"
                                size="sm"
                                type="button"
                                variant="outline"
                                disabled={locked}
                                aria-describedby={`${outlineId}-${item.occurrenceId}`}
                                onClick={() => visit.observePublic(item.occurrenceId, 'replacement')}
                              >
                                {m.studio_point_replace_selected({ title: item.title }, options)}
                              </Button>
                            ) : null}
                            {!matching ? (
                              <Button
                                className="ui-control-sm"
                                size="sm"
                                type="button"
                                variant="outline"
                                disabled={locked}
                                onClick={() => visit.observePublic(item.occurrenceId, 'before')}
                              >
                                {m.studio_draft_point_use_before({ title: item.title }, options)}
                              </Button>
                            ) : null}
                          </>
                        )}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ol>
            </>
          )}
        </>
      ) : null}
    </>
  );
  return (
    <section
      ref={outline}
      tabIndex={-1}
      className="studio-stack"
      aria-label={title}
      aria-busy={state.kind === 'loading'}
    >
      {collapse && state.kind !== 'failed' ? (
        <NativeDisclosure
          label={collapse}
          key={command.kind === 'active' ? command.chapter?.item.occurrenceId : undefined}
        >
          <div className="studio-stack">{contents}</div>
        </NativeDisclosure>
      ) : (
        <>
          <h2>{title}</h2>
          {contents}
        </>
      )}
    </section>
  );
}

/** Illustrative stories and the mounted point route share the complete review/recovery surface. */
export function HostedPublicationPointView({
  visit,
  locale,
  onBack,
  preparationHref,
  readPublicPin,
}: {
  visit: HostedPublicationPointVisit;
  locale: Locale;
  onBack?: () => void;
  preparationHref?: string;
  readPublicPin?: PublicPinReader;
}) {
  const state = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const reader = useSyncExternalStore(visit.readerLink.subscribe, visit.readerLink.snapshot, visit.readerLink.snapshot);
  const [comparing, setComparing] = useState(false);
  const operation = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLHeadingElement>(null);
  const selected = useRef<HTMLHeadingElement>(null);
  const chapter = state.kind === 'active' && state.chapter?.observation === state.observation ? state.chapter : null;
  const matched = state.kind === 'active' ? publicationPointReplacement(state) : null;
  const selection = matched ?? chapter;
  const previousSelection = useRef(selection);
  useEffect(() => {
    if (selection && selection !== previousSelection.current) {
      selected.current?.focus({ preventScroll: true });
      selected.current?.scrollIntoView?.({ block: 'start' });
    }
    previousSelection.current = selection;
  }, [selection]);
  const options = { locale };
  const phase = state.kind === 'active' ? state.phase : 'ended';
  const { permissionPending, requestNavigation } = usePointDeparture(visit.sourceConsent, locale, () => {
    const current = visit.snapshot();
    return current.kind === 'active' && (current.phase === 'submitting' || current.phase === 'uncertain');
  });
  const previousPhase = useRef(phase);
  useEffect(() => {
    if (previousPhase.current === 'review' && phase === 'idle') operation.current?.focus();
    previousPhase.current = phase;
    if (visit.isCurrent() && ['review', 'stale', 'rejected', 'uncertain', 'acknowledged'].includes(phase))
      feedback.current?.focus();
  }, [visit, phase]);
  if (state.kind === 'ended') return <p role="alert">{m.studio_draft_point_ended({}, options)}</p>;
  const locked = !visit.canEdit() || phase === 'review';
  const manuscript = state.chapter?.item.kind === 'chapter' && 'documentId' in state.chapter.item.target;
  const acknowledged = phase === 'acknowledged';
  const review = phase === 'review' || phase === 'uncertain' || phase === 'submitting' || acknowledged;
  const replacement = matched?.item;
  const activeParent =
    state.destination === null
      ? (state.parent?.item.occurrenceId ?? null)
      : (state.ancestors.find((a) => a.draft.item.occurrenceId === state.destination)?.draft.item.parentId ?? null);
  const destination = state.ancestors.find((a) => a.draft.item.occurrenceId === activeParent);
  const destinationTitle =
    state.destination === null
      ? state.parent?.item.title
      : (destination?.include ? destination.draft : destination?.public)?.item.title;
  const publication = state.publication?.snapshot();
  const summary =
    matched?.item.kind === 'chapter' && chapter?.item.kind === 'chapter' ? (
      <ReplacementSummary
        acknowledged={acknowledged}
        released={matched.item}
        draft={chapter.item}
        page={
          publication?.kind === 'ready' && publication.page.revisionId === matched.revisionId
            ? publication.page
            : undefined
        }
        locale={locale}
      />
    ) : null;
  const rootChapter = chapter?.item.parentId === null;
  const simpleAddition = rootChapter && state.operation === 'publish' && !state.ancestors.length;
  const copy = bookReleaseCopy[locale];
  const navigation =
    onBack || preparationHref ? (
      <div className="studio-action-row">
        {onBack ? (
          <Button className="ui-control" type="button" variant="outline" onClick={() => requestNavigation(onBack)}>
            {m.studio_point_back_draft({}, options)}
          </Button>
        ) : null}
        {preparationHref ? (
          <a className="studio-skip min-h-11" href={localizeHref(preparationHref, options)}>
            {m.studio_book_prepare_release({}, options)}
          </a>
        ) : null}
      </div>
    ) : null;
  return (
    <div className="studio-workspace mx-auto w-full max-w-4xl px-4 py-8">
      <div className={review ? 'mx-auto max-w-prose' : ''}>
        <header className="studio-stack pb-4">
          <h1>
            {!review || acknowledged ? (
              <a className="hover:underline" href={localizeHref(visit.editorHref, options)}>
                {state.owner.title || m.threads_untitled({}, options)}
              </a>
            ) : (
              state.owner.title || m.threads_untitled({}, options)
            )}
          </h1>
          {!review && !comparing ? <h2>{m.studio_point_publication_heading({}, options)}</h2> : null}
          {!review && !comparing ? (
            <p className="studio-help max-w-prose">
              {state.owner.threadId === null ? copy.one : m.studio_point_publication_help({}, options)}
            </p>
          ) : null}
          {state.owner.threadId === null && state.draft && state.publication && !acknowledged && (
            <ReleaseComparisonView
              key={state.observation}
              visit={visit}
              state={state}
              locale={locale}
              open={comparing}
              show={setComparing}
            />
          )}
          {!review && !comparing ? navigation : null}
        </header>
        {!comparing && (
          <div className="studio-stack gap-8">
            {!review ? (
              <>
                {!state.owner.publicationId && (
                  <p>
                    {preparationHref
                      ? m.studio_book_first_release_pending({}, options)
                      : m.studio_point_first_release({}, options)}
                  </p>
                )}
                <NativeDisclosure label={m.catalogue_technical_details({}, options)}>
                  <dl className="grid min-w-0 gap-2 text-sm">
                    <IdentifierDetail
                      label={m.studio_draft_point_head_label({}, options)}
                      value={state.owner.headRevisionId}
                    />
                    {state.owner.publicationId && (
                      <IdentifierDetail
                        label={m.studio_point_public_outline({}, options)}
                        value={state.owner.publicationId}
                      />
                    )}
                  </dl>
                </NativeDisclosure>
                <section className="studio-stack" aria-label={m.studio_draft_point_operation({}, options)}>
                  <h2 ref={operation} tabIndex={-1}>
                    {m.studio_draft_point_operation({}, options)}
                  </h2>
                  <div className="studio-action-row">
                    <Button
                      className="ui-control"
                      type="button"
                      variant={state.operation === 'publish' ? 'default' : 'outline'}
                      aria-pressed={state.operation === 'publish'}
                      disabled={locked}
                      onClick={() => visit.setOperation('publish')}
                    >
                      {m.studio_point_add_public({}, options)}
                    </Button>
                    <Button
                      className="ui-control"
                      type="button"
                      variant={state.operation === 'replace' ? 'default' : 'outline'}
                      aria-pressed={state.operation === 'replace'}
                      disabled={locked}
                      onClick={() => visit.setOperation('replace')}
                    >
                      {m.studio_point_replace_public({}, options)}
                    </Button>
                  </div>
                  {state.operation === 'replace' ? <p>{m.arc_point_replace_help({}, options)}</p> : null}
                  {chapter ? (
                    <h3 className="scroll-mt-20 font-semibold" tabIndex={-1} ref={selected}>
                      {matched ? copy.compare : m.studio_draft_point_version({}, options)}
                    </h3>
                  ) : null}
                  {summary ?? (
                    <Anchor locale={locale} anchor={chapter} empty={m.studio_point_choose_chapter({}, options)} />
                  )}
                  {chapter?.item.kind === 'chapter' ? (
                    <section className="studio-stack" aria-label={m.studio_draft_point_version({}, options)}>
                      <div className="studio-action-row">
                        <Button
                          className="ui-control"
                          type="button"
                          variant="outline"
                          disabled={locked}
                          onClick={() => void visit.readVersion()}
                        >
                          {m.studio_draft_point_reread({}, options)}
                        </Button>
                      </div>
                      {state.version ? (
                        <HostedPointVersion current={visit.isCurrent} version={state.version} locale={locale} />
                      ) : null}
                    </section>
                  ) : null}
                  {readPublicPin &&
                  visit.canEdit() &&
                  state.owner.publicationId &&
                  chapter?.item.kind === 'chapter' &&
                  chapter.revisionId === state.owner.headRevisionId ? (
                    <HostedPublicationPointComparison
                      key={JSON.stringify([
                        state.owner.catalogueId,
                        state.owner.publicationId,
                        state.observation,
                        chapter.revisionId,
                        chapter.item.occurrenceId,
                      ])}
                      visit={visit}
                      catalogueId={state.owner.catalogueId}
                      releaseRevisionId={state.owner.publicationId}
                      chapter={chapter.item}
                      paired={!!matched}
                      read={readPublicPin}
                      locale={locale}
                    />
                  ) : null}
                  {state.operation === 'replace' && !matched && chapter ? (
                    <p>{m.studio_point_choose_public({}, options)}</p>
                  ) : null}
                </section>
                {state.draft ? (
                  <Window
                    visit={visit}
                    window={state.draft}
                    publicSnapshot={false}
                    locked={locked}
                    locale={locale}
                    collapse={rootChapter ? m.studio_draft_point_outline({}, options) : undefined}
                  />
                ) : null}
                {state.publication && (state.operation !== 'replace' || chapter) ? (
                  <Window
                    visit={visit}
                    window={state.publication}
                    publicSnapshot
                    locked={locked}
                    locale={locale}
                    collapse={
                      simpleAddition ? copy.position : matched ? m.studio_point_public_outline({}, options) : undefined
                    }
                  />
                ) : null}
                {state.operation === 'publish' ? (
                  <section
                    className="studio-stack"
                    aria-label={
                      simpleAddition ? m.studio_point_placement({}, options) : m.studio_point_ancestors({}, options)
                    }
                  >
                    {!simpleAddition ? (
                      <>
                        <h2>{m.studio_point_ancestors({}, options)}</h2>
                        <p className="studio-help">{m.studio_point_ancestor_help({}, options)}</p>
                      </>
                    ) : null}
                    <ol className="studio-draft-list">
                      {state.ancestors.map((a) => (
                        <li className="studio-stack" key={a.draft.item.occurrenceId}>
                          <Anchor locale={locale} anchor={a.draft} empty="" />
                          {a.public && !a.include ? (
                            <p>{m.studio_point_already_public({ title: a.public.item.title }, options)}</p>
                          ) : null}
                          <div className="studio-action-row">
                            <Button
                              className="ui-control-sm"
                              size="sm"
                              type="button"
                              variant="outline"
                              disabled={locked}
                              aria-pressed={a.include}
                              onClick={() => visit.includeAncestor(a.draft.item.occurrenceId, !a.include)}
                            >
                              {m.studio_point_include_ancestor({ title: a.draft.item.title }, options)}
                            </Button>
                            {a.include ? (
                              <>
                                <Button
                                  className="ui-control-sm"
                                  size="sm"
                                  type="button"
                                  variant="outline"
                                  disabled={locked}
                                  onClick={() => visit.useAncestorParent(a.draft.item.occurrenceId)}
                                >
                                  {m.studio_draft_point_use_parent({ title: a.draft.item.title }, options)}
                                </Button>
                                <Button
                                  className="ui-control-sm"
                                  size="sm"
                                  type="button"
                                  variant="outline"
                                  disabled={locked}
                                  aria-pressed={state.destination === a.draft.item.occurrenceId}
                                  onClick={() => visit.destination(a.draft.item.occurrenceId)}
                                >
                                  {m.studio_point_place_ancestor({ title: a.draft.item.title }, options)}
                                </Button>
                                <Anchor
                                  locale={locale}
                                  anchor={a.before}
                                  empty={m.studio_draft_point_end({}, options)}
                                />
                              </>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ol>
                    <h3>{m.studio_point_placement({}, options)}</h3>
                    <dl className="grid min-w-0 grid-cols-[auto_1fr] gap-x-4 gap-y-1 wrap-anywhere">
                      <dt>{m.studio_draft_point_parent({}, options)}</dt>
                      <dd>
                        <Anchor locale={locale} anchor={state.parent} empty={m.studio_draft_point_root({}, options)} />
                      </dd>
                      <dt>{m.studio_draft_point_before({}, options)}</dt>
                      <dd>
                        <Anchor locale={locale} anchor={state.before} empty={m.studio_draft_point_end({}, options)} />
                      </dd>
                    </dl>
                    <p className="studio-help wrap-anywhere">
                      {activeParent && !destinationTitle ? (
                        <ReferenceMessage
                          value={activeParent}
                          label={m.studio_draft_point_parent({}, options)}
                          locale={locale}
                          text={m.studio_point_anchor_destination({ parent: activeParent }, options)}
                        />
                      ) : (
                        m.studio_point_anchor_destination(
                          { parent: destinationTitle ?? m.studio_draft_point_root({}, options) },
                          options,
                        )
                      )}
                    </p>
                    <div className="studio-action-row">
                      <Button
                        className="ui-control"
                        type="button"
                        variant="outline"
                        disabled={locked}
                        onClick={visit.root}
                      >
                        {m.studio_draft_point_root({}, options)}
                      </Button>
                      <Button
                        className="ui-control"
                        type="button"
                        variant="outline"
                        disabled={locked}
                        aria-pressed={state.destination === null}
                        onClick={() => visit.destination(null)}
                      >
                        {m.studio_point_place_chapter({}, options)}
                      </Button>
                      <Button
                        className="ui-control"
                        type="button"
                        variant="outline"
                        disabled={locked}
                        onClick={visit.end}
                      >
                        {m.studio_draft_point_end({}, options)}
                      </Button>
                    </div>
                  </section>
                ) : null}
              </>
            ) : null}
            <section
              className="studio-stack"
              aria-busy={phase === 'loading' || phase === 'selecting' || phase === 'submitting'}
            >
              <h2 ref={feedback} tabIndex={-1}>
                {acknowledged
                  ? m.studio_release_published_snapshot({}, options)
                  : phase === 'stale'
                    ? m.studio_draft_point_stale({}, options)
                    : phase === 'uncertain'
                      ? m.studio_article_uncertain({}, options)
                      : review
                        ? m.studio_release_review_heading({}, options)
                        : m.studio_draft_point_review({}, options)}
              </h2>
              {phase === 'stale' ? <p role="alert">{m.studio_draft_point_stale_help({}, options)}</p> : null}
              {phase === 'uncertain' ? <p role="alert">{m.studio_workspace_failure_uncertain({}, options)}</p> : null}
              {phase === 'rejected' && state.error?.gamebook ? (
                <GamebookReleaseError
                  locale={locale}
                  problem={state.error.gamebook}
                  source={
                    state.chapter?.item.occurrenceId === state.error.gamebook.occurrenceId &&
                    state.chapter.revisionId === state.owner.headRevisionId
                      ? {
                          catalogueId: state.owner.catalogueId,
                          revision: state.chapter.revisionId,
                          viewer: visit.viewer,
                          current: visit.isCurrent,
                          bookHref:
                            state.owner.threadId === null ? localizeHref(visit.editorHref, { locale }) : undefined,
                        }
                      : undefined
                  }
                  title={(id) => (state.chapter?.item.occurrenceId === id ? state.chapter.item.title : undefined)}
                />
              ) : phase === 'rejected' ? (
                <p role="alert">
                  {manuscript
                    ? m.studio_point_manuscript_unavailable({}, options)
                    : m.studio_point_eligibility_help({}, options)}
                </p>
              ) : null}
              {state.error && phase !== 'uncertain' && phase !== 'rejected' ? (
                <p role="alert">{m.studio_point_recovery({}, options)}</p>
              ) : null}
              {phase === 'uncertain' ? (
                <div className="studio-action-row">
                  <Button
                    className="ui-control"
                    type="button"
                    disabled={permissionPending}
                    onClick={() => void visit.submit()}
                  >
                    {m.studio_workspace_retry({}, options)}
                  </Button>
                </div>
              ) : null}
              {review && state.intent ? (
                <>
                  <div className="studio-stack border-y py-4">
                    {!acknowledged ? (
                      <p className="studio-help">
                        {replacement
                          ? m.studio_point_replace_public({}, options)
                          : m.studio_point_add_public({}, options)}
                      </p>
                    ) : null}
                    {replacement ? (
                      summary
                    ) : acknowledged ? null : (
                      <>
                        {publicationPointAncestors(state)?.map(({ draft, include, before, public: existing }) => (
                          <p key={draft.item.occurrenceId}>
                            {include
                              ? m.studio_point_include_ancestor({ title: draft.item.title }, options)
                              : existing?.item.title}
                            {include && before ? (
                              <> · {m.studio_draft_point_use_before({ title: before.item.title }, options)}</>
                            ) : null}
                          </p>
                        ))}
                        <p>
                          {state.parent?.item.title ?? m.studio_draft_point_root({}, options)} ·{' '}
                          {state.before
                            ? m.studio_draft_point_use_before({ title: state.before.item.title }, options)
                            : m.studio_draft_point_end({}, options)}
                        </p>
                      </>
                    )}
                    {!replacement ? <h3>{chapter?.item.title}</h3> : null}
                    {!acknowledged && state.version ? (
                      <HostedPointVersion current={visit.isCurrent} version={state.version} locale={locale} />
                    ) : null}
                  </div>
                  {acknowledged ? (
                    <>
                      {state.readbackError ? <p role="alert">{m.studio_point_readback_help({}, options)}</p> : null}
                      <HostedReleaseReaderLink binding={visit.readerLink} point={state} locale={locale} />
                      {!reader ? (
                        <Button
                          className="ui-control"
                          type="button"
                          variant="outline"
                          onClick={() => void visit.readback()}
                        >
                          {m.studio_draft_point_retry_read({}, options)}
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                  <NativeDisclosure label={m.studio_point_placement({}, options)}>
                    <dl className="grid min-w-0 gap-2 wrap-anywhere">
                      {acknowledged ? (
                        <>
                          <IdentifierDetail
                            label={m.studio_release_published_snapshot({}, options)}
                            value={state.receipt!.revisionId}
                          />
                        </>
                      ) : null}
                      <IdentifierDetail
                        label={m.studio_draft_point_head_label({}, options)}
                        value={state.intent.request.body.expectedRevisionId}
                      />
                      <IdentifierDetail
                        label={m.studio_point_public_outline({}, options)}
                        value={state.intent.request.body.expectedPublicationId}
                      />
                      {replacement?.kind === 'chapter' ? (
                        <>
                          <IdentifierDetail
                            label={m.studio_draft_point_occurrence({}, options)}
                            value={replacement.occurrenceId}
                          />
                          <div>
                            <dt>{m.studio_draft_point_title({}, options)}</dt>
                            <dd>{replacement.title}</dd>
                          </div>
                          <IdentifierDetail
                            label={m.studio_book_history_pinned({}, options)}
                            value={replacement.target.revisionId}
                          />
                        </>
                      ) : (
                        <>
                          <IdentifierDetail
                            label={m.studio_draft_point_occurrence({}, options)}
                            value={state.intent.request.body.occurrenceId}
                          />
                          <div>
                            <dt>{m.studio_draft_point_title({}, options)}</dt>
                            <dd>{state.chapter?.item.title}</dd>
                          </div>
                        </>
                      )}
                      <IdentifierDetail
                        label={m.studio_book_language_source({}, options)}
                        value={state.intent.request.body.target.revisionId}
                      />
                    </dl>
                  </NativeDisclosure>
                </>
              ) : null}
              {review && !acknowledged ? (
                <p>
                  {manuscript
                    ? m.arc_point_publish_manuscript({}, options)
                    : releaseSelectionCopy[locale].languageScope}
                </p>
              ) : null}
              {review && !manuscript && visit.sourceConsent ? (
                <HostedSourceConsentView
                  visit={visit.sourceConsent}
                  bookTitle={state.owner.title ?? m.threads_untitled({}, options)}
                  locale={locale}
                  disabled={phase === 'submitting'}
                />
              ) : null}
              {['loading', 'selecting', 'submitting'].includes(phase) ? (
                <p role="status">{m.studio_draft_point_loading({}, options)}</p>
              ) : null}
              {!locked && state.operation === 'publish' && !publicationPointReady(state) ? (
                <p className="studio-help">{m.studio_point_ready_help({}, options)}</p>
              ) : null}
              <div className="studio-action-row">
                {!locked ? (
                  <Button
                    className="ui-control"
                    type="button"
                    disabled={!publicationPointReady(state)}
                    onClick={visit.review}
                  >
                    {m.studio_draft_point_review({}, options)}
                  </Button>
                ) : null}
                {phase === 'review' ? (
                  <Button
                    className="ui-control"
                    type="button"
                    disabled={permissionPending}
                    onClick={() => void visit.submit()}
                  >
                    {m.studio_point_confirm({}, options)}
                  </Button>
                ) : null}
                {phase === 'review' ? (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    disabled={permissionPending}
                    onClick={visit.cancelReview}
                  >
                    {m.studio_draft_point_edit({}, options)}
                  </Button>
                ) : null}
                {phase === 'stale' || !locked ? (
                  <Button className="ui-control" type="button" variant="outline" onClick={() => void visit.refresh()}>
                    {m.studio_point_refresh({}, options)}
                  </Button>
                ) : null}
              </div>
            </section>
            {acknowledged ? navigation : null}
            {acknowledged && state.publication ? (
              <Window visit={visit} window={state.publication} publicSnapshot locked locale={locale} />
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
