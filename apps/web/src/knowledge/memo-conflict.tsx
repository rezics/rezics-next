import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import type { MemoDetail } from './memo';
import { memoDate, MemoLinks } from './memo-list';
import { MemoLabels } from './memo-organization';
import { reconcileMemo, type MemoDraft } from './memo-reconcile';
import { knowledgeControl } from './workspace';

type Side = 'mine' | 'saved';

function ChooseVersion({
  question,
  selection,
  select,
  children,
}: {
  question: string;
  selection: Side | undefined;
  select: (side: Side) => void;
  children: (side: Side) => ReactNode;
}) {
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="font-medium">{question}</legend>
      <RadioGroup
        aria-label={question}
        value={selection ?? ''}
        onValueChange={(next) => {
          if (next === 'mine' || next === 'saved') select(next);
        }}
      >
        {(['mine', 'saved'] as const).map((side) => (
          <div className="min-w-0 border-t border-border pb-2" key={side}>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 font-medium">
              <RadioGroupItem value={side} />
              {side === 'mine' ? m.knowledge_private_your_draft() : m.knowledge_private_native_version()}
            </label>
            {children(side)}
          </div>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

function DraftReview({
  base,
  mine,
  saved,
  locale,
  apply,
}: {
  base: MemoDetail;
  mine: MemoDraft;
  saved: MemoDetail;
  locale: string;
  apply: (draft: MemoDraft) => void;
}) {
  const plan = useMemo(() => reconcileMemo(base, mine, saved), [base, mine, saved]);
  const [text, setText] = useState<Side>();
  const [labels, setLabels] = useState<Side>();
  const versions = { mine, saved };
  const body = plan.body ?? (text && versions[text].body);
  const tags = plan.tags ?? (labels && versions[labels].tags);
  const pinned = plan.pinned;
  return (
    <div className="min-w-0 space-y-4 text-sm [overflow-wrap:anywhere]">
      {plan.body ? (
        <DocumentBody document={plan.body} locale={locale} />
      ) : (
        <ChooseVersion question={m.notes_duet_text()} selection={text} select={setText}>
          {(side) => <DocumentBody document={versions[side].body} locale={locale} />}
        </ChooseVersion>
      )}
      {!plan.tags && (
        <ChooseVersion question={m.notes_duet_labels()} selection={labels} select={setLabels}>
          {(side) =>
            versions[side].tags.length ? (
              <MemoLabels value={{ tags: versions[side].tags, pinned: false }} />
            ) : (
              <p>{m.notes_duet_none()}</p>
            )
          }
        </ChooseVersion>
      )}
      <div className="space-y-3 border-t border-border pt-3">
        <MemoLabels value={{ pinned, tags: tags ?? [] }} />
        <Button
          className={knowledgeControl}
          disabled={!body || !tags}
          onClick={() => {
            if (body && tags) apply({ body, tags, pinned });
          }}
        >
          {m.notes_duet_apply()}
        </Button>
      </div>
    </div>
  );
}

export function MemoConflict({
  base,
  mine,
  saved,
  acknowledged,
  editable,
  busy,
  locale,
  apply,
  keep,
  useSaved,
}: {
  base: MemoDetail | undefined;
  mine: MemoDraft;
  saved: MemoDetail;
  acknowledged: boolean;
  editable: boolean;
  busy: boolean;
  locale: string;
  apply: (draft: MemoDraft) => void;
  keep: () => void;
  useSaved: () => void;
}) {
  const [review, setReview] = useState<MemoDraft>();
  const trigger = useRef<HTMLButtonElement>(null);
  const notice = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    // A disabled Save button drops focus while the fresh version loads. Do not
    // interrupt someone who kept typing while waiting for that read.
    if (document.activeElement !== document.body) return;
    const target = trigger.current ?? notice.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'center' });
  }, []);
  const original = !acknowledged && base?.memoId === saved.memoId ? base : undefined;
  const canCompare = editable && !!original;
  const open =
    canCompare && !busy && review?.body === mine.body && review.tags === mine.tags && review.pinned === mine.pinned;
  return (
    <section className="space-y-3 border-t border-border pt-3" ref={notice} tabIndex={-1}>
      {acknowledged && <p role="status">{m.knowledge_private_readback_confirmed()}</p>}
      <p role="alert">{m.knowledge_private_conflict()}</p>
      {editable && !canCompare && <p className="text-sm">{m.knowledge_private_draft_retained()}</p>}
      <div className="flex flex-wrap gap-2">
        {canCompare ? (
          <Button
            className={knowledgeControl}
            ref={trigger}
            aria-haspopup="dialog"
            aria-expanded={open}
            disabled={busy}
            onClick={() => setReview(mine)}
          >
            {m.notes_duet_review()}
          </Button>
        ) : editable ? (
          <Button className={knowledgeControl} disabled={busy} onClick={keep}>
            {m.knowledge_memo_keep()}
          </Button>
        ) : null}
        <Button className={knowledgeControl} variant="outline" onClick={useSaved}>
          {m.knowledge_memo_use_saved()}
        </Button>
      </div>
      <h2 className="font-semibold">
        {m.knowledge_private_native_version()} · {memoDate(saved.savedAt, locale)}
      </h2>
      <MemoLabels value={saved} />
      <DocumentBody document={saved.body} locale={locale} />
      <MemoLinks detail={saved} locale={locale} />
      <ResponsiveDialog
        open={open}
        title={m.notes_duet_review()}
        description={m.notes_duet_hint()}
        onOpenChange={(show) => {
          if (!show) setReview(undefined);
        }}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => trigger.current ?? false}
      >
        {open && original && review && (
          <DraftReview base={original} mine={review} saved={saved} locale={locale} apply={apply} />
        )}
      </ResponsiveDialog>
    </section>
  );
}
