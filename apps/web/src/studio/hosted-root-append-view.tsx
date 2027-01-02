import { HostedOutlinePages } from './hosted-outline-pages';
import { RevisionReference } from './version-reference';
import { fullDateTime } from '../threads/byline-time';
import { ExactVersionDetails } from './revisions';
import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { previewStudioExtension } from './draft-preview';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { HostedDraftPickerView } from './hosted-draft-picker-view';
import type { HostedOutlineWindow } from './hosted-outline-window';
import type { HostedRootAppendVisit } from './hosted-root-append';
import './studio.css';

function RootAppendOutline({ window, locale }: { window: HostedOutlineWindow; locale: Locale }) {
  const state = useSyncExternalStore(window.subscribe, window.snapshot, window.snapshot);
  const options = { locale };
  return (
    <section
      className="studio-stack"
      tabIndex={-1}
      aria-label={m.studio_root_append_outline({}, options)}
      aria-busy={state.kind === 'loading'}
    >
      <h2>{m.studio_root_append_outline({}, options)}</h2>
      <p className="studio-help">{m.studio_root_append_outline_help({}, options)}</p>
      {state.kind === 'loading' ? <p role="status">{m.studio_root_append_loading({}, options)}</p> : null}
      {state.kind === 'failed' ? (
        <div className="studio-stack" role="alert">
          <p>{m.studio_root_append_readback_failed({}, options)}</p>
          <div className="studio-action-row">
            <Button className="ui-control" type="button" variant="outline" onClick={() => void window.load()}>
              {m.studio_root_append_retry_page({}, options)}
            </Button>
          </div>
        </div>
      ) : null}
      {state.kind === 'ready' ? (
        <HostedOutlinePages
          section={m.studio_root_append_outline({}, options)}
          locale={locale}
          window={window}
          page={state.page}
        >
          {!state.page.items.length ? <p>{m.studio_root_append_empty_page({}, options)}</p> : null}
          <ol className="studio-draft-list">
            {state.page.items.map((item) => (
              <li key={item.occurrenceId}>
                <span>
                  {item.availability === 'available' ? item.title : m.studio_root_append_withheld({}, options)}
                </span>
                <span className="studio-help">
                  {m.studio_root_append_position({ position: String(item.position) }, options)}
                </span>
              </li>
            ))}
          </ol>
        </HostedOutlinePages>
      ) : null}
    </section>
  );
}

export function HostedRootAppendView({ visit, locale }: { visit: HostedRootAppendVisit; locale: Locale }) {
  const state = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const titleId = useId();
  const feedback = useRef<HTMLHeadingElement>(null);
  const title = useRef<HTMLInputElement>(null);
  const saved = useRef<HTMLHeadingElement>(null);
  const focusRequest = useRef<{ origin: Element | null; target: 'feedback' | 'edit' | 'next-edit' } | null>(null);
  const options = { locale };
  const phase = state.kind === 'active' ? state.phase : 'ended';
  const refreshing = state.kind === 'active' && state.refreshing;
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
      else if (pending.target === 'next-edit') saved.current?.focus();
      else title.current?.focus();
    }
  }, [visit, state, phase, refreshing]);
  const focusAfter = (action: () => void | Promise<void>, target: 'feedback' | 'edit' | 'next-edit' = 'feedback') => {
    focusRequest.current = { origin: document.activeElement, target };
    void action();
  };
  if (state.kind === 'ended') return <p role="alert">{m.studio_root_append_ended({}, options)}</p>;
  const selection = state.selection;
  const editable = visit.canEdit();
  const locked = !editable || state.phase === 'review';
  const intent = state.intent;
  const feedbackTitle =
    state.phase === 'acknowledged'
      ? m.studio_root_append_acknowledged({}, options)
      : state.phase === 'next-edit'
        ? m.studio_draft_command_current_head({}, options)
        : state.phase === 'uncertain'
          ? m.studio_root_append_uncertain({}, options)
          : state.phase === 'stale'
            ? m.studio_root_append_stale({}, options)
            : state.phase === 'rejected'
              ? m.studio_root_append_rejected({}, options)
              : m.studio_root_append_review({}, options);
  const reviewing = ['review', 'submitting', 'uncertain', 'stale', 'acknowledged', 'next-edit', 'rejected'].includes(
    state.phase,
  );
  return (
    <div className="studio-workspace mx-auto w-full max-w-4xl px-4 py-8">
      <header className="studio-header">
        <h1>{visit.bookTitle || m.studio_root_append_heading({}, options)}</h1>
        <a className="studio-skip" href={localizeHref('/studio?books=1', options)}>
          {m.studio_root_append_return({}, options)}
        </a>
        <p className="studio-help max-w-prose">{m.studio_root_append_help({}, options)}</p>
      </header>
      <div className="studio-stack gap-8">
        {phase !== 'next-edit' && !intent ? (
          <p className="studio-help">
            <RevisionReference message={m.studio_root_append_head} value={state.head} locale={options.locale} />
          </p>
        ) : null}
        {state.receipt && phase !== 'acknowledged' ? (
          <p className="studio-help break-all">
            <RevisionReference
              message={m.studio_draft_command_history}
              value={state.receipt.revisionId}
              locale={options.locale}
            />
          </p>
        ) : null}
        <section
          className="studio-stack"
          aria-label={m.studio_root_append_saved({}, options)}
          aria-busy={state.phase === 'selecting'}
        >
          <h2 ref={saved} tabIndex={-1}>
            {m.studio_root_append_saved({}, options)}
          </h2>
          <HostedDraftPickerView
            picker={visit.picker}
            disabled={locked}
            onSelect={(postId) => void visit.select(postId)}
          />
          {selection ? (
            <>
              <h3>{selection.revision.title}</h3>
              <time dateTime={selection.revision.savedAt}>{fullDateTime(selection.revision.savedAt, locale)}</time>
              <ExactVersionDetails exact={selection.revision.exact} />
              <DocumentBody
                renderExtension={previewStudioExtension}
                document={selection.revision.body}
                visitKey={JSON.stringify([selection.revision.exact, locale])}
              />
              <Label htmlFor={titleId}>{m.studio_root_append_title({}, options)}</Label>
              <Input
                ref={title}
                id={titleId}
                value={state.title}
                disabled={locked}
                onChange={(event) => visit.setTitle(event.target.value)}
              />
              <p className="studio-help">{m.studio_root_append_title_help({}, options)}</p>
              {editable && state.phase !== 'review' ? (
                <div className="studio-action-row">
                  <Button
                    className="ui-control"
                    type="button"
                    disabled={!state.title.trim() || [...state.title.trim()].length > 256}
                    onClick={() => focusAfter(visit.review)}
                  >
                    {m.studio_root_append_review({}, options)}
                  </Button>
                </div>
              ) : null}
            </>
          ) : null}
          {state.phase === 'selecting' || state.phase === 'preparing' ? (
            <p role="status">{m.studio_root_append_loading({}, options)}</p>
          ) : null}
        </section>
        {reviewing ? (
          <section className="studio-stack" aria-busy={state.phase === 'submitting' || state.refreshing}>
            <h2 ref={feedback} tabIndex={-1}>
              {feedbackTitle}
            </h2>
            {intent ? (
              <p>
                <RevisionReference
                  value={intent.request.body.expectedRevisionId}
                  locale={locale}
                  message={({ revisionId }) =>
                    m.studio_root_append_intent({ title: intent.request.body.title, revisionId }, options)
                  }
                />
              </p>
            ) : null}
            {state.phase === 'uncertain' ? <p role="alert">{m.studio_root_append_replay_help({}, options)}</p> : null}
            {state.phase === 'stale' && !refreshing ? (
              <p role="alert">{m.studio_root_append_stale_help({}, options)}</p>
            ) : null}
            {state.phase === 'acknowledged' ? (
              <p role="status">
                <RevisionReference
                  message={m.studio_root_append_receipt}
                  value={state.receipt!.revisionId}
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
            {state.phase === 'rejected' ? <p role="alert">{m.studio_root_append_rejected_help({}, options)}</p> : null}
            <div className="studio-action-row">
              {phase === 'acknowledged' || phase === 'next-edit' ? (
                <Button className="ui-control" type="button" disabled={refreshing} onClick={() => focusAfter(visit.nextEdit, 'next-edit')}>
                  {phase === 'acknowledged'
                    ? m.studio_draft_command_next_edit({}, options)
                    : m.studio_draft_command_retry_next({}, options)}
                </Button>
              ) : null}
              {state.phase === 'review' || state.phase === 'uncertain' ? (
                <Button className="ui-control" type="button" onClick={() => focusAfter(visit.submit)}>
                  {state.phase === 'uncertain'
                    ? m.studio_root_append_replay({}, options)
                    : m.studio_root_append_submit({}, options)}
                </Button>
              ) : null}
              {state.phase === 'review' ? (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  onClick={() => focusAfter(visit.cancelReview, 'edit')}
                >
                  {m.studio_root_append_edit({}, options)}
                </Button>
              ) : null}
              {state.phase === 'stale' && !refreshing ? (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={state.refreshing}
                  onClick={() => focusAfter(visit.refreshHead, 'edit')}
                >
                  {m.studio_root_append_refresh({}, options)}
                </Button>
              ) : null}
            </div>
            {state.refreshing || state.phase === 'submitting' ? (
              <p role="status">{m.studio_root_append_loading({}, options)}</p>
            ) : null}
            {state.phase === 'stale' && state.error && !state.refreshing && state.error.kind !== 'stale' ? (
              <p role="alert">{m.studio_root_append_refresh_failed({}, options)}</p>
            ) : null}
          </section>
        ) : null}
        <RootAppendOutline key={state.head} window={state.outline} locale={locale} />
      </div>
    </div>
  );
}
