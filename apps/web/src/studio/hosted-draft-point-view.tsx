import { HostedOutlinePages } from './hosted-outline-pages';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { RevisionReference } from './version-reference';
import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { OutlineParent, HostedPointPin, HostedPointVersion } from './hosted-draft-point-version-view';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { HostedDraftPickerView } from './hosted-draft-picker-view';
import { draftPointReady, type DraftRemovalAnchor, type HostedDraftPointVisit } from './hosted-draft-points';
import type { HostedOutlineWindow } from './hosted-outline-window';
import { HostedHistoryDisclosure } from './hosted-history-view';
import type { HostedHistoryBinding } from './hosted-history';
import './studio.css';

function Anchor({ anchor, fallback, locale }: { anchor: DraftRemovalAnchor | null; fallback: string; locale: Locale }) {
  const options = { locale };
  return anchor ? (
    <div className="studio-stack gap-1">
      <span>
        {anchor.item.availability === 'unavailable' ? (
          m.studio_book_history_chapter_unavailable({}, options)
        ) : (
          <bdi>{anchor.item.title}</bdi>
        )}
      </span>
      {(anchor.item.availability === 'unavailable' || anchor.sameTitle) && (
        <span className="studio-help">
          {m.studio_draft_point_position({ position: anchor.item.position.toLocaleString(locale) }, options)}{' '}
          <ResourceIdentifier
            value={anchor.item.occurrenceId}
            label={m.studio_draft_point_occurrence({}, options)}
            locale={locale}
          />
        </span>
      )}
      {!anchor.confirmed ? (
        <p className="studio-help">
          <RevisionReference message={m.studio_draft_point_observed} value={anchor.revisionId} locale={locale} />{' '}
          {m.studio_draft_point_reobserve({}, options)}
        </p>
      ) : null}
    </div>
  ) : (
    <span>{fallback}</span>
  );
}

function Outline({
  visit,
  window,
  locale,
  locked,
  onOpenChapter,
  onOpenPermission,
}: {
  visit: HostedDraftPointVisit;
  window: HostedOutlineWindow;
  locale: Locale;
  locked: boolean;
  onOpenChapter?: (occurrenceId: string, opener: HTMLButtonElement) => void;
  onOpenPermission?: (occurrenceId: string, opener: HTMLButtonElement) => void;
}) {
  const state = useSyncExternalStore(window.subscribe, window.snapshot, window.snapshot);
  const command = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const options = { locale };
  const choice = command.kind === 'active' ? command.choice : null;
  const parentId = choice?.parent?.item.occurrenceId ?? null;
  const moveId = choice?.move?.item.occurrenceId;
  const destinationLocked = locked || choice?.kind === 'update' || choice?.kind === 'remove';
  const pagingLocked = locked && !(command.kind === 'active' && command.phase === 'acknowledged');
  const positions = new Intl.NumberFormat(locale);
  const outlineId = useId();
  return (
    <section
      className="studio-stack"
      tabIndex={-1}
      aria-label={m.studio_draft_point_outline({}, options)}
      aria-busy={state.kind === 'loading'}
    >
      <h2>{m.studio_draft_point_outline({}, options)}</h2>
      <p className="studio-help">{m.studio_draft_point_window_help({}, options)}</p>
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
        <HostedOutlinePages
          section={m.studio_draft_point_outline({}, options)}
          locale={locale}
          window={window}
          page={state.page}
          busy={pagingLocked}
        >
          {!state.page.items.length ? <p>{m.studio_draft_point_empty({}, options)}</p> : null}
          <ol className="studio-draft-list">
            {state.page.items.map((item) => (
              <li key={item.occurrenceId} className="studio-stack [overflow-wrap:anywhere]">
                <p>{item.availability === 'available' ? item.title : m.studio_draft_point_unavailable({}, options)}</p>
                <p className="studio-help" id={`${outlineId}-position-${item.occurrenceId}`}>
                  {item.kind === 'part'
                    ? m.studio_draft_point_kind_part({}, options)
                    : m.studio_draft_point_kind_chapter({}, options)}
                  {' · '}
                  {m.studio_draft_point_position({ position: positions.format(item.position) }, options)}
                </p>
                {item.availability === 'available' && item.kind === 'chapter' ? (
                  <HostedPointPin item={item} locale={locale} />
                ) : null}
                <p className="studio-help wrap-anywhere" id={`${outlineId}-id-${item.occurrenceId}`}>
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
                {item.availability === 'available' ? (
                  <div className="studio-action-row">
                    {item.kind === 'chapter' && onOpenChapter ? (
                      <Button
                        className="ui-control-sm"
                        size="sm"
                        type="button"
                        variant="outline"
                        disabled={locked}
                        aria-describedby={`${outlineId}-position-${item.occurrenceId} ${outlineId}-id-${item.occurrenceId}`}
                        onClick={(event) => onOpenChapter(item.occurrenceId, event.currentTarget)}
                      >
                        {m.studio_book_edit_chapter({ title: item.title }, options)}
                      </Button>
                    ) : null}
                    {item.kind === 'chapter' && 'postId' in item.target && onOpenPermission ? (
                      <Button
                        className="ui-control-sm"
                        size="sm"
                        type="button"
                        variant="outline"
                        disabled={locked}
                        aria-describedby={`${outlineId}-position-${item.occurrenceId} ${outlineId}-id-${item.occurrenceId}`}
                        onClick={(event) => onOpenPermission(item.occurrenceId, event.currentTarget)}
                      >
                        {m.studio_source_consent_heading({}, options)}
                      </Button>
                    ) : null}
                    <Button
                      className="ui-control-sm"
                      size="sm"
                      type="button"
                      variant="outline"
                      disabled={locked}
                      aria-pressed={choice?.kind === 'move' && choice.move?.item.occurrenceId === item.occurrenceId}
                      onClick={() => visit.observe(item.occurrenceId, 'move')}
                    >
                      {m.studio_draft_point_use_move({ title: item.title }, options)}
                    </Button>
                    {item.kind === 'part' ? (
                      <Button
                        className="ui-control-sm"
                        size="sm"
                        type="button"
                        variant="outline"
                        disabled={destinationLocked || moveId === item.occurrenceId}
                        aria-pressed={choice?.parent?.item.occurrenceId === item.occurrenceId}
                        onClick={() => visit.observe(item.occurrenceId, 'parent')}
                      >
                        {m.studio_draft_point_use_parent({ title: item.title }, options)}
                      </Button>
                    ) : null}
                    <Button
                      className="ui-control-sm"
                      size="sm"
                      type="button"
                      variant="outline"
                      disabled={destinationLocked || moveId === item.occurrenceId || item.parentId !== parentId}
                      aria-pressed={choice?.before?.item.occurrenceId === item.occurrenceId}
                      onClick={() => visit.observe(item.occurrenceId, 'before')}
                    >
                      {choice?.kind === 'move'
                        ? m.studio_draft_point_move_before({ title: item.title }, options)
                        : m.studio_draft_point_use_before({ title: item.title }, options)}
                    </Button>
                    <Button
                      className="ui-control-sm"
                      size="sm"
                      type="button"
                      variant="outline"
                      disabled={locked}
                      aria-describedby={`${outlineId}-position-${item.occurrenceId} ${outlineId}-id-${item.occurrenceId}`}
                      aria-pressed={choice?.update?.item.occurrenceId === item.occurrenceId}
                      onClick={() => visit.observe(item.occurrenceId, 'update')}
                    >
                      {m.studio_point_update_selected({ title: item.title }, options)}
                    </Button>
                    <Button
                      className="ui-control-sm"
                      size="sm"
                      type="button"
                      variant="outline"
                      disabled={locked}
                      onClick={() => visit.observe(item.occurrenceId, 'removal')}
                    >
                      {m.studio_draft_point_use_remove({ title: item.title }, options)}
                    </Button>
                  </div>
                ) : item.kind === 'chapter' ? (
                  <div className="studio-action-row">
                    <Button
                      className="ui-control-sm"
                      size="sm"
                      type="button"
                      variant="outline"
                      disabled={locked}
                      aria-describedby={`${outlineId}-position-${item.occurrenceId} ${outlineId}-id-${item.occurrenceId}`}
                      aria-pressed={choice?.removal?.item.occurrenceId === item.occurrenceId}
                      onClick={() => visit.observe(item.occurrenceId, 'removal')}
                    >
                      {m.studio_draft_point_remove({}, options)}
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        </HostedOutlinePages>
      ) : null}
    </section>
  );
}

export function HostedDraftPointView({
  visit,
  locale,
  onPublication,
  onOpenChapter,
  onOpenPermission,
  history,
}: {
  visit: HostedDraftPointVisit;
  locale: Locale;
  onPublication?: () => void;
  onOpenChapter?: (occurrenceId: string, opener: HTMLButtonElement) => void;
  onOpenPermission?: (occurrenceId: string, opener: HTMLButtonElement) => void;
  history?: HostedHistoryBinding;
}) {
  const state = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const options = { locale };
  const titleId = useId();
  const titleInput = useRef<HTMLInputElement>(null);
  const feedback = useRef<HTMLHeadingElement>(null);
  const operation = useRef<HTMLHeadingElement>(null);
  const focusRequest = useRef<{ origin: Element | null; target: 'feedback' | 'edit' | 'next-edit' } | null>(null);
  const phase = state.kind === 'active' ? state.phase : 'ended';
  const titleEditable = state.kind === 'active' && state.choice.kind !== 'move' && state.choice.kind !== 'remove';
  const refreshing = state.kind === 'active' && state.refreshing;

  // Only an explicit review/recovery action requests focus. Any subsequent navigation cancels it.
  useEffect(() => {
    const moved = () => {
      focusRequest.current = null;
    };
    const keyed = (event: KeyboardEvent) => {
      if (event.key === 'Tab') moved();
    };
    document.addEventListener('focusin', moved);
    document.addEventListener('pointerdown', moved);
    document.addEventListener('keydown', keyed);
    return () => {
      document.removeEventListener('focusin', moved);
      document.removeEventListener('pointerdown', moved);
      document.removeEventListener('keydown', keyed);
    };
  }, []);
  useEffect(() => {
    const pending = focusRequest.current;
    if (!pending || !visit.isCurrent()) return;
    const ready =
      pending.target === 'next-edit'
        ? phase === 'idle' || (phase === 'next-edit' && !refreshing)
        : pending.target === 'edit'
          ? phase === 'idle' || (phase === 'stale' && !refreshing)
          : !refreshing && ['idle', 'review', 'acknowledged', 'uncertain', 'stale', 'rejected'].includes(phase);
    if (!ready) return;
    focusRequest.current = null;
    const stillHere =
      document.activeElement === pending.origin ||
      (!pending.origin?.isConnected && document.activeElement === document.body);
    if (stillHere) {
      if ((pending.target === 'feedback' && phase !== 'idle') || phase === 'stale' || phase === 'next-edit')
        feedback.current?.focus();
      else if (pending.target === 'next-edit') operation.current?.focus();
      else if (titleEditable) titleInput.current?.focus();
      else operation.current?.focus();
    }
  }, [visit, state, phase, titleEditable, refreshing]);
  const focusAfter = (action: () => void | Promise<void>, target: 'feedback' | 'edit' | 'next-edit' = 'feedback') => {
    focusRequest.current = { origin: document.activeElement, target };
    void action();
  };

  if (state.kind === 'ended') return <p role="alert">{m.studio_draft_point_ended({}, options)}</p>;
  const editable = visit.canEdit();
  const locked = !editable || phase === 'review';
  const { choice, selection, intent } = state;
  const manuscript = choice.update?.item.kind === 'chapter' && 'documentId' in choice.update.item.target;
  const body = intent?.request.body;
  const showEditor = !body || phase === 'rejected';
  const update = choice.update?.item;
  const withheld = choice.removal?.item.availability === 'unavailable' ? choice.removal : null;
  const version = choice.manuscript?.view ?? selection?.revision;
  const selected = choice.move ?? choice.update ?? choice.removal;
  const selectedChapter =
    selected?.item.availability === 'available' && selected.item.kind === 'chapter' ? selected.item : null;

  const feedbackTitle =
    phase === 'acknowledged'
      ? m.studio_draft_point_acknowledged({}, options)
      : phase === 'next-edit'
        ? m.studio_draft_command_current_head({}, options)
        : phase === 'uncertain'
          ? m.studio_draft_point_uncertain({}, options)
          : phase === 'stale'
            ? m.studio_draft_point_stale({}, options)
            : phase === 'rejected'
              ? m.studio_draft_point_rejected({}, options)
              : m.studio_draft_point_review({}, options);
  return (
    <div className="studio-workspace mx-auto w-full max-w-4xl px-4 py-8 [overflow-wrap:anywhere]">
      <header className="studio-header">
        <h1>{visit.bookTitle || m.studio_draft_point_heading({}, options)}</h1>
        <p className="studio-help max-w-prose">{m.studio_draft_point_help({}, options)}</p>
        <div className="studio-action-row">
          {onPublication ? (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={locked && phase !== 'acknowledged'}
              onClick={onPublication}
            >
              {m.studio_point_publication_heading({}, options)}
            </Button>
          ) : null}
          <a className="studio-toc-open" href={localizeHref('/studio?books=1', options)}>
            {m.studio_root_append_return({}, options)}
          </a>
          <a className="studio-toc-open" href={localizeHref(visit.editorHref, options)}>
            {m.studio_draft_point_editor({}, options)}
          </a>
        </div>
      </header>
      <div className="studio-stack gap-8">
        {showEditor && phase !== 'next-edit' ? (
          <p className="studio-help">
            <RevisionReference message={m.studio_draft_point_head} value={state.head} locale={locale} />
          </p>
        ) : null}
        {showEditor && (
          <section className="studio-stack" aria-label={m.studio_draft_point_operation({}, options)}>
            <h2 ref={operation} tabIndex={-1}>
              {m.studio_draft_point_operation({}, options)}
            </h2>
            <div className="studio-action-row">
              {(['part', 'chapter', 'move', 'update', 'remove'] as const).map((kind) => (
                <Button
                  className="ui-control-sm"
                  size="sm"
                  key={kind}
                  type="button"
                  variant="outline"
                  aria-pressed={choice.kind === kind}
                  disabled={locked}
                  onClick={() => visit.setKind(kind)}
                >
                  {kind === 'part'
                    ? m.studio_draft_point_part({}, options)
                    : kind === 'move'
                      ? m.studio_draft_point_move({}, options)
                      : kind === 'update'
                        ? m.studio_point_update({}, options)
                        : kind === 'chapter'
                          ? m.studio_draft_point_chapter({}, options)
                          : m.studio_draft_point_remove({}, options)}
                </Button>
              ))}
            </div>
            {choice.kind === 'remove' ? (
              <>
                <p>
                  {withheld ? m.arc_point_remove_unavailable({}, options) : m.studio_draft_point_subtree({}, options)}
                </p>
                <Anchor
                  anchor={choice.removal}
                  fallback={m.studio_draft_point_choose_remove({}, options)}
                  locale={locale}
                />
              </>
            ) : (
              <>
                {choice.kind === 'move' ? (
                  <>
                    <h3>{m.studio_draft_point_source({}, options)}</h3>
                    <Anchor
                      anchor={choice.move}
                      fallback={m.studio_draft_point_choose_move({}, options)}
                      locale={locale}
                    />
                    <p className="studio-help">{m.studio_draft_point_move_help({}, options)}</p>
                  </>
                ) : null}
                {choice.kind === 'update' ? (
                  <>
                    <Anchor
                      anchor={choice.update}
                      fallback={m.studio_point_choose_update({}, options)}
                      locale={locale}
                    />
                    <p>
                      {manuscript
                        ? m.studio_point_manuscript_update({}, options)
                        : choice.update?.item.kind === 'chapter'
                          ? m.studio_point_update_help({}, options)
                          : m.studio_draft_point_review_help({}, options)}
                    </p>
                  </>
                ) : (
                  <>
                    <dl className="grid min-w-0 gap-2 wrap-anywhere sm:grid-cols-[auto_minmax(0,1fr)]">
                      <dt>{m.studio_draft_point_parent({}, options)}</dt>
                      <dd>
                        <Anchor
                          anchor={choice.parent}
                          fallback={m.studio_draft_point_root({}, options)}
                          locale={locale}
                        />
                      </dd>
                      <dt>{m.studio_draft_point_destination_before({}, options)}</dt>
                      <dd>
                        <Anchor
                          anchor={choice.before}
                          fallback={m.studio_draft_point_end({}, options)}
                          locale={locale}
                        />
                      </dd>
                    </dl>
                    <div className="studio-action-row">
                      <Button
                        className="ui-control"
                        type="button"
                        variant="outline"
                        disabled={locked}
                        aria-pressed={choice.parent === null}
                        onClick={visit.root}
                      >
                        {m.studio_draft_point_root({}, options)}
                      </Button>
                      <Button
                        className="ui-control"
                        type="button"
                        variant="outline"
                        disabled={locked}
                        aria-pressed={choice.before === null}
                        onClick={visit.end}
                      >
                        {m.studio_draft_point_end({}, options)}
                      </Button>
                    </div>
                  </>
                )}
                {choice.kind !== 'move' ? (
                  <>
                    <Label htmlFor={titleId}>{m.studio_draft_point_title({}, options)}</Label>
                    <Input
                      ref={titleInput}
                      id={titleId}
                      value={state.title}
                      disabled={locked}
                      onChange={(event) => visit.setTitle(event.target.value)}
                    />
                    <p className="studio-help">{m.studio_draft_point_title_help({}, options)}</p>
                  </>
                ) : null}
              </>
            )}
          </section>
        )}
        {choice.kind === 'chapter' || (choice.kind === 'update' && choice.update?.item.kind === 'chapter') ? (
          <section
            className="studio-stack"
            aria-label={m.studio_draft_point_version({}, options)}
            aria-busy={phase === 'selecting' || phase === 'preparing'}
          >
            <h2>{m.studio_draft_point_version({}, options)}</h2>
            {showEditor && choice.kind === 'update' ? (
              <div className="studio-action-row">
                {visit.canReadDraft() ? (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    disabled={locked || !choice.update?.confirmed}
                    onClick={() => void visit.readCurrentDraft()}
                  >
                    {m.studio_book_select_current_chapter_draft({}, options)}
                  </Button>
                ) : null}
                {(!manuscript || (choice.update?.confirmed && phase === 'rejected' && !choice.manuscript)) && (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    disabled={locked || !choice.update?.confirmed}
                    onClick={() => void visit.readUpdateVersion()}
                  >
                    {m.studio_draft_point_reread({}, options)}
                  </Button>
                )}
              </div>
            ) : null}
            {manuscript ? (
              choice.manuscript ? (
                <HostedPointVersion current={visit.isCurrent} version={choice.manuscript} locale={locale} />
              ) : null
            ) : showEditor ? (
              <HostedDraftPickerView
                picker={visit.picker}
                disabled={locked}
                onSelect={(postId) => void visit.select(postId)}
              />
            ) : null}
            {!manuscript && selection ? (
              <>
                <h3>{selection.revision.title}</h3>
                <HostedPointVersion current={visit.isCurrent} version={selection.revision} locale={locale} />
                {choice.versionHead !== state.head && phase !== 'preparing' && choice.kind === 'chapter' ? (
                  <div className="studio-stack">
                    <p>{m.studio_draft_point_version_stale({}, options)}</p>
                    <div className="studio-action-row">
                      <Button
                        className="ui-control"
                        type="button"
                        variant="outline"
                        disabled={locked}
                        onClick={() => void visit.rereadVersion()}
                      >
                        {m.studio_draft_point_reread({}, options)}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </>
            ) : null}
          </section>
        ) : null}
        <section
          className="studio-stack"
          aria-busy={phase === 'submitting' || phase === 'preparing' || state.refreshing}
        >
          <h2 ref={feedback} tabIndex={-1}>
            {feedbackTitle}
          </h2>
          {!showEditor && body && intent ? (
            <>
              <dl className="grid min-w-0 gap-x-6 gap-y-3 wrap-anywhere sm:grid-cols-[auto_minmax(0,1fr)]">
                {selected ? (
                  <>
                    <dt className="text-muted-foreground">
                      {choice.kind === 'move'
                        ? m.studio_draft_point_source({}, options)
                        : choice.kind === 'remove'
                          ? m.studio_draft_point_remove({}, options)
                          : m.studio_point_update({}, options)}
                    </dt>
                    <dd>
                      <Anchor anchor={selected} fallback="" locale={locale} />
                      {selectedChapter && <HostedPointPin item={selectedChapter} locale={locale} />}
                    </dd>
                  </>
                ) : null}
                {'title' in body ? (
                  <>
                    <dt className="text-muted-foreground">{m.studio_draft_point_title({}, options)}</dt>
                    <dd>
                      <bdi>{body.title}</bdi>
                    </dd>
                  </>
                ) : null}
                {'target' in body && body.target && update?.kind === 'chapter' ? (
                  <>
                    <dt className="text-muted-foreground">{m.studio_book_language_source({}, options)}</dt>
                    <dd>
                      <bdi>{version?.title}</bdi>{' '}
                      <ResourceIdentifier
                        value={body.target.revisionId}
                        label={m.studio_book_language_source({}, options)}
                        locale={locale}
                        peers={[update.target.revisionId]}
                      />
                    </dd>
                  </>
                ) : null}
                {'parentId' in body ? (
                  <>
                    <dt className="text-muted-foreground">{m.studio_draft_point_parent({}, options)}</dt>
                    <dd>
                      <Anchor
                        anchor={choice.parent}
                        fallback={m.studio_draft_point_root({}, options)}
                        locale={locale}
                      />
                    </dd>
                    <dt className="text-muted-foreground">{m.studio_draft_point_destination_before({}, options)}</dt>
                    <dd>
                      <Anchor anchor={choice.before} fallback={m.studio_draft_point_end({}, options)} locale={locale} />
                    </dd>
                  </>
                ) : null}
              </dl>
              {choice.kind === 'move' && <p>{m.studio_draft_point_move_help({}, options)}</p>}
              {choice.kind === 'remove' && (
                <p>
                  {withheld ? m.arc_point_remove_unavailable({}, options) : m.studio_draft_point_subtree({}, options)}
                </p>
              )}
              {choice.kind === 'update' && selectedChapter && (
                <p>
                  {manuscript ? m.studio_point_manuscript_update({}, options) : m.studio_point_update_help({}, options)}
                </p>
              )}
              <NativeDisclosure label={m.catalogue_technical_details({}, options)}>
                <dl className="grid min-w-0 gap-3 py-2 text-sm">
                  <IdentifierDetail
                    label={m.studio_draft_point_catalogue({}, options)}
                    value={intent.request.catalogueId}
                  />
                  <IdentifierDetail
                    label={m.studio_draft_point_head_label({}, options)}
                    value={body.expectedRevisionId}
                  />
                  <IdentifierDetail label={m.studio_draft_point_occurrence({}, options)} value={body.occurrenceId} />
                  {selectedChapter && (
                    <IdentifierDetail
                      label={m.studio_book_history_pinned({}, options)}
                      value={selectedChapter.target.revisionId}
                    />
                  )}
                  {'target' in body && body.target && (
                    <IdentifierDetail
                      label={m.studio_book_language_source({}, options)}
                      value={body.target.revisionId}
                    />
                  )}
                  {'parentId' in body && body.parentId && (
                    <IdentifierDetail label={m.studio_draft_point_parent({}, options)} value={body.parentId} />
                  )}
                  {'beforeOccurrenceId' in body && body.beforeOccurrenceId && (
                    <IdentifierDetail
                      label={m.studio_draft_point_destination_before({}, options)}
                      value={body.beforeOccurrenceId}
                    />
                  )}
                </dl>
              </NativeDisclosure>
            </>
          ) : null}
          {phase === 'uncertain' ? <p role="alert">{m.studio_draft_point_replay_help({}, options)}</p> : null}
          {phase === 'stale' && !refreshing ? <p role="alert">{m.studio_draft_point_stale_help({}, options)}</p> : null}
          {phase === 'acknowledged' ? (
            <p role="status" className="wrap-anywhere">
              <RevisionReference
                message={m.studio_draft_point_receipt}
                value={state.receipt!.revisionId}
                locale={options.locale}
              />
            </p>
          ) : null}
          {state.receipt && phase !== 'acknowledged' ? (
            <p className="studio-help wrap-anywhere">
              <RevisionReference
                message={m.studio_draft_command_history}
                value={state.receipt.revisionId}
                locale={options.locale}
              />
            </p>
          ) : null}
          {phase === 'acknowledged' || phase === 'next-edit' ? (
            <p className="studio-help">{m.studio_draft_command_next_help({}, options)}</p>
          ) : null}
          {phase === 'next-edit' && state.error && !refreshing ? (
            <div role="alert" className="studio-stack">
              <p>{m.studio_draft_command_next_failed({}, options)}</p>
              <p>{state.error.message}</p>
            </div>
          ) : null}
          {phase === 'rejected' ? <p role="alert">{m.studio_draft_point_rejected_help({}, options)}</p> : null}
          {state.refreshing || phase === 'submitting' || phase === 'selecting' || phase === 'preparing' ? (
            <p role="status">{m.studio_draft_point_loading({}, options)}</p>
          ) : null}
          {phase === 'stale' && state.error && state.error.kind !== 'stale' && !state.refreshing ? (
            <p role="alert">{m.studio_draft_point_refresh_failed({}, options)}</p>
          ) : null}
          {editable && phase !== 'review' && !draftPointReady(state) ? (
            <p className="studio-help">
              {choice.kind === 'move'
                ? m.studio_draft_point_move_review_help({}, options)
                : m.studio_draft_point_review_help({}, options)}
            </p>
          ) : null}
          <div className="studio-action-row">
            {phase === 'acknowledged' || phase === 'next-edit' ? (
              <Button className="ui-control" type="button" disabled={refreshing} onClick={() => focusAfter(visit.nextEdit, 'next-edit')}>
                {phase === 'acknowledged'
                  ? m.studio_draft_command_next_edit({}, options)
                  : m.studio_draft_command_retry_next({}, options)}
              </Button>
            ) : null}
            {editable && phase !== 'review' ? (
              <Button className="ui-control" type="button" disabled={!draftPointReady(state)} onClick={() => focusAfter(visit.review)}>
                {m.studio_draft_point_review({}, options)}
              </Button>
            ) : null}
            {phase === 'review' || phase === 'uncertain' ? (
              <Button className="ui-control" type="button" onClick={() => focusAfter(visit.submit)}>
                {phase === 'uncertain'
                  ? m.studio_draft_point_replay({}, options)
                  : m.studio_draft_point_submit({}, options)}
              </Button>
            ) : null}
            {phase === 'review' ? (
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                onClick={() => focusAfter(visit.cancelReview, 'edit')}
              >
                {m.studio_draft_point_edit({}, options)}
              </Button>
            ) : null}
            {phase === 'stale' && !refreshing ? (
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={state.refreshing}
                onClick={() => focusAfter(visit.refreshHead, 'edit')}
              >
                {m.studio_draft_point_refresh({}, options)}
              </Button>
            ) : null}
          </div>
        </section>
        {(showEditor || phase === 'acknowledged' || phase === 'next-edit') && (
          <Outline
            visit={visit}
            window={state.outline}
            locale={locale}
            locked={locked}
            {...(onOpenChapter ? { onOpenChapter } : {})}
            {...(onOpenPermission ? { onOpenPermission } : {})}
          />
        )}
        {history ? <HostedHistoryDisclosure binding={history} /> : null}
      </div>
    </div>
  );
}
