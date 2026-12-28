import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import type { BookTocRow } from './book-toc';
import {
  reviewArrangement,
  validPlacementTitle,
  type Arrangement,
  type ArrangementEditor,
  type ArrangementReview,
} from './manuscript-arrangement';
import { arrangementCopy } from './manuscript-arrangement-copy';
import { overviewCopy } from './manuscript-overview-copy';
import { Changed, Denied, type ReleaseComparison } from './release-comparison';
import { workbenchCopy } from './workbench-copy';

type Props = {
  audit: ReleaseComparison;
  organizer: ArrangementEditor;
  choice: Arrangement;
  change: (choice: Arrangement) => void;
  choose: () => void;
  cancel: () => void;
};
type Phase = 'order' | 'reading' | 'review' | 'saving' | 'uncertain' | 'changed' | 'denied' | 'saved';
const control = 'ui-control h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere';
const field = 'min-h-11 min-w-0 rounded-md border bg-background px-3';

export function ArrangeChapters({ audit, organizer, choice, change, choose, cancel }: Props) {
  const { editor, index } = organizer;
  const { chapters, parent, before } = choice;
  const { locale, visit } = audit;
  const options = { locale };
  const copy = arrangementCopy(locale);
  const desk = overviewCopy(locale);
  const [phase, setPhase] = useState<Phase>('order');
  const [review, setReview] = useState<ArrangementReview>();
  const [problem, setProblem] = useState<string>();
  const request = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = useRef(new Map<string, HTMLLIElement>());
  const busy = phase === 'reading' || phase === 'saving';
  const edited = phase === 'order' || phase === 'reading';
  const unresolved = phase === 'uncertain' || phase === 'saving';
  const obsolete = phase === 'changed' || phase === 'denied';
  const completed = phase === 'saved';
  const count = (n: number) => n.toLocaleString(locale);
  useAuthoringDeparture(
    !completed && !obsolete,
    unresolved,
    'arrange-' + audit.state.owner.catalogueId,
    undefined,
    undefined,
    undefined,
    workbenchCopy[locale].departure,
    (location) => JSON.stringify([location.pathname, location.search]),
  );
  useEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    if (!busy) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'start' });
    }
  }, [phase, busy]);

  function move(from: number, to: number | null) {
    const next = [...chapters];
    const [entry] = next.splice(from, 1);
    if (!entry) return;
    if (to !== null) next.splice(to, 0, entry);
    const focused = next[to ?? Math.min(from, next.length - 1)];
    change({ ...choice, chapters: next });
    if (focused) requestAnimationFrame(() => rows.current.get(focused.saved.documentId)?.focus());
  }

  async function proceed() {
    if (request.current || !visit.isCurrent()) return;
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    const active = () => !signal.aborted && visit.isCurrent();
    setProblem(undefined);
    try {
      if (phase === 'order') {
        setPhase('reading');
        const next = await reviewArrangement(audit, choice, signal);
        if (active()) {
          setReview(next);
          setPhase('review');
        }
        return;
      }
      if (!review || (phase !== 'review' && phase !== 'uncertain')) return;
      setPhase('saving');
      // An acknowledged command can already have moved the head. Recovery
      // uses the adapter's retained payload and key without reading a new base.
      if (phase !== 'uncertain') await audit.verify(signal);
      if (!active()) return;
      const result = await editor.change(review.request, signal);
      if (!active()) return;
      if (result.ok) setPhase('saved');
      else if (editor.hasUnresolvedCommand()) setPhase('uncertain');
      else if (result.error.kind === 'denied' || result.error.kind === 'withdrawn') setPhase('denied');
      else if (result.error.kind === 'stale') setPhase('changed');
      else {
        setReview(undefined);
        setProblem(result.error.message);
        setPhase('order');
      }
    } catch (error) {
      if (!active()) return;
      if (editor.hasUnresolvedCommand()) setPhase('uncertain');
      else if (error instanceof Denied) setPhase('denied');
      else if (error instanceof Changed) setPhase('changed');
      else {
        setReview(undefined);
        setProblem(m.studio_workspace_unavailable({}, options));
        setPhase('order');
      }
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  const parents = index.rows.filter((row) => row.placement.target.kind === 'part' && row.depth + 1 < index.maxDepth);
  const siblings = index.children.get(parent) ?? [];
  const parentLabel = m.studio_draft_point_parent({}, options);
  const beforeLabel = m.studio_draft_point_destination_before({}, options);
  // Number the confirmed additions in preorder, including all descendants
  // of the insertion part when appending after its last child.
  let first = before ? audit.draft.rows.get(before)!.number : index.rows.length + 1;
  if (parent && !before) {
    first = audit.draft.rows.get(parent)!.number + 1;
    while (index.rows[first - 1]?.ancestors.includes(parent)) first++;
  }
  function name(row: BookTocRow, shift = 0) {
    const { occurrenceId, title } = row.placement;
    return '#' + count(audit.draft.rows.get(occurrenceId)!.number + shift) + ' ' + title;
  }
  const root = m.studio_draft_point_root({}, options);
  const end = m.studio_draft_point_end({}, options);
  const actions = (
    <div className="studio-action-row">
      {completed || obsolete ? (
        <Button className={control} type="button" onClick={() => void visit.refresh()}>
          {completed ? desk.back : m.studio_point_refresh({}, options)}
        </Button>
      ) : (
        <>
          <Button
            className={control}
            type="button"
            disabled={busy || !chapters.length || !chapters.every((row) => validPlacementTitle(row.title))}
            onClick={() => void proceed()}
          >
            {phase === 'uncertain' ? m.studio_workspace_retry({}, options) : edited ? copy.review : copy.save}
          </Button>
          {edited && (
            <Button className={control} variant="outline" type="button" disabled={busy} onClick={choose}>
              {copy.back}
            </Button>
          )}
          {phase === 'review' && (
            <Button
              className={control}
              variant="outline"
              type="button"
              onClick={() => {
                setReview(undefined);
                setPhase('order');
              }}
            >
              {m.studio_draft_point_edit({}, options)}
            </Button>
          )}
          {phase === 'order' && (
            <Button className={control} variant="ghost" type="button" onClick={cancel}>
              {m.action_cancel({}, options)}
            </Button>
          )}
        </>
      )}
    </div>
  );
  return (
    <section aria-label={copy.arrange} className="studio-stack">
      <h2 className="scroll-mt-20" ref={heading} tabIndex={-1}>
        {completed ? copy.saved : edited ? copy.arrange : copy.review} · {count(chapters.length)}
      </h2>
      {obsolete ? (
        <p role="alert">{phase === 'changed' ? copy.changed : m.studio_visit_ended({}, options)}</p>
      ) : (
        <>
          <p>{copy.private}</p>
          {busy && <p role="status">{m.studio_draft_point_loading({}, options)}</p>}
          {problem && <p role="alert">{problem}</p>}
          {phase === 'uncertain' && <p role="alert">{m.studio_draft_point_replay_help({}, options)}</p>}
          {edited ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid min-w-0 gap-1">
                  {parentLabel}
                  <select
                    className={field}
                    disabled={busy}
                    value={parent ?? ''}
                    onChange={(event) => change({ ...choice, parent: event.target.value || null, before: null })}
                  >
                    <option value="">{root}</option>
                    {parents.map((row) => (
                      <option key={row.placement.occurrenceId} value={row.placement.occurrenceId}>
                        {name(row)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid min-w-0 gap-1">
                  {beforeLabel}
                  <select
                    className={field}
                    disabled={busy}
                    value={before ?? ''}
                    onChange={(event) => change({ ...choice, before: event.target.value || null })}
                  >
                    <option value="">{end}</option>
                    {siblings.map((row) => (
                      <option key={row.placement.occurrenceId} value={row.placement.occurrenceId}>
                        {name(row)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="studio-help">{m.studio_draft_point_title_help({}, options)}</p>
            </>
          ) : (
            <>
              <h3 className="font-semibold">{copy.positions}</h3>
              <dl className="grid gap-2 sm:grid-cols-2">
                <div>
                  <dt className="studio-help">{parentLabel}</dt>
                  <dd>
                    <bdi>{parent ? name(index.byId.get(parent)!) : root}</bdi>
                  </dd>
                </div>
                <div>
                  <dt className="studio-help">{beforeLabel}</dt>
                  <dd>
                    <bdi>{before ? name(index.byId.get(before)!, chapters.length) : end}</bdi>
                  </dd>
                </div>
              </dl>
            </>
          )}
          {completed && actions}
          <ol className="divide-y">
            {chapters.map(({ saved, title }, i) => {
              const { documentId } = saved;
              const identity = count(i + 1) + ' · ' + (saved.title || m.threads_untitled({}, options));
              return (
                <li
                  key={documentId}
                  tabIndex={-1}
                  ref={(node) => {
                    if (node) rows.current.set(documentId, node);
                    else rows.current.delete(documentId);
                  }}
                  className="grid min-w-0 scroll-mt-20 gap-2 py-3 wrap-anywhere"
                >
                  <div className="flex flex-wrap items-center gap-x-3">
                    <h3 className="min-w-0 font-medium">
                      <bdi>{edited ? identity : '#' + count(first + i) + ' · ' + title.trim()}</bdi>
                    </h3>
                    <ResourceIdentifier
                      label={m.knowledge_private_document_id({}, options)}
                      value={documentId}
                      locale={locale}
                    />
                  </div>
                  {edited ? (
                    <div className="flex min-w-0 flex-wrap items-end gap-2">
                      <label className="grid min-w-0 flex-auto gap-1">
                        {m.studio_draft_point_title({}, options)}
                        <Input
                          maxLength={512}
                          value={title}
                          disabled={busy}
                          aria-invalid={!validPlacementTitle(title)}
                          onChange={(e) =>
                            change({
                              ...choice,
                              chapters: chapters.map((entry, n) =>
                                n === i ? { ...entry, title: e.target.value } : entry,
                              ),
                            })
                          }
                        />
                      </label>
                      <div className="flex gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="size-11"
                          disabled={busy || i === 0}
                          aria-label={m.studio_book_move_up_title({ title: identity }, options)}
                          onClick={() => move(i, i - 1)}
                        >
                          <ArrowUp aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="size-11"
                          disabled={busy || i + 1 === chapters.length}
                          aria-label={m.studio_book_move_down_title({ title: identity }, options)}
                          onClick={() => move(i, i + 1)}
                        >
                          <ArrowDown aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-11"
                          disabled={busy || chapters.length === 1}
                          aria-label={m.studio_book_remove({}, options) + ' · ' + identity}
                          onClick={() => move(i, null)}
                        >
                          <X aria-hidden />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="studio-help flex flex-wrap gap-x-2">
                        <bdi>{saved.title}</bdi>
                        <ResourceIdentifier
                          label={m.studio_revision_selected({}, options)}
                          value={saved.revisionId}
                          locale={locale}
                        />
                      </div>
                      {review?.excerpts[i] && (
                        <p className="max-w-prose">
                          <bdi>{review.excerpts[i]}</bdi>
                        </p>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
      {!completed && actions}
    </section>
  );
}
