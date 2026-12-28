import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { reconcilePageCopy } from './reconcile-page-copy';
import { Passage } from './writing-passage';
import { parallelWriting, type ParallelDraft, type WritingChoices } from './parallel-writing';
import type { KnowledgePrivateHead } from './private-knowledge';
import { knowledgeControl } from './workspace';

type ReviewProps = {
  base: KnowledgePrivateHead;
  draft: ParallelDraft;
  saved: KnowledgePrivateHead;
  locale: string;
  apply: (writing: Pick<ParallelDraft, 'title' | 'body'>, current: () => boolean) => Promise<boolean>;
};

export function ParallelReview(props: ReviewProps) {
  const options = { locale: props.locale as never };
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const title = m.knowledge_parallel_open({}, options);
  return (
    <>
      <Button
        ref={opener}
        type="button"
        className={knowledgeControl}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {title}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={(reconcilePageCopy[props.locale as Locale] ?? reconcilePageCopy.en).scope}
        closeLabel={m.editor_workbench_close({}, options)}
        finalFocus={() => opener.current ?? false}
        className="sm:max-w-2xl"
      >
        {open && <Choices {...props} cancel={() => setOpen(false)} />}
      </ResponsiveDialog>
    </>
  );
}

function Choices({ base, draft, saved, locale, apply, cancel }: ReviewProps & { cancel: () => void }) {
  const options = { locale: locale as never };
  const review = useMemo(() => parallelWriting(base, draft, saved), [base, draft, saved]);
  const plan = typeof review === 'string' ? null : review;
  const copy = reconcilePageCopy[locale as Locale] ?? reconcilePageCopy.en;
  const [selected, setSelected] = useState<WritingChoices>(
    () => new Map(plan?.rows.filter((row) => !row.conflict && !row.same).map((row) => [row.id, 'mine'] as const)),
  );
  const [offset, setOffset] = useState(0);
  const [state, setState] = useState<'idle' | 'checking' | 'failed'>('idle');
  const generation = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = state === 'checking';
  useLayoutEffect(
    () => () => {
      generation.current++;
    },
    [plan],
  );
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, [offset]);

  if (review === 'unsafe-end') return <p role="alert">{m.knowledge_parallel_end_changed({}, options)}</p>;
  if (review === 'unsafe-gap') return <p role="alert">{m.knowledge_parallel_gap_changed({}, options)}</p>;
  if (!plan) return <p role="alert">{m.knowledge_parallel_unsupported({}, options)}</p>;
  const peers = [base.revisionId, saved.revisionId];
  const pageSize = 4;
  const rows = plan.rows;
  function choose(id: string, option: 'saved' | 'mine' | 'both') {
    const next = new Map(selected);
    if (option === 'saved') next.delete(id);
    else next.set(id, option);
    setSelected(next);
    setState('idle');
  }

  async function useSelection() {
    if (!plan || busy) return;
    const token = ++generation.current;
    const current = () => generation.current === token;
    setState('checking');
    try {
      const next = plan.combine(selected);
      if (next && (await apply(next, current))) return;
    } catch {
      // Keep the choices after validation or transport failure.
    }
    if (current()) setState('failed');
  }

  return (
    <div className="min-w-0 space-y-3 text-sm wrap-anywhere">
      <h3 ref={heading} tabIndex={-1} className="font-medium">
        {m.knowledge_parallel_base({}, options)} · {shortenIdentifier(base.revisionId, peers)}
        {' → '}
        {m.revisiondesk_current({}, options)} · {shortenIdentifier(saved.revisionId, peers)}
      </h3>
      <div className="divide-y border-y">
        {rows.slice(offset, offset + pageSize).map((row) => {
          const marked = row.marked;
          const following = row.insert && plan.following;
          const name = row.id
            ? m.noterescue_block({ position: row.position! }, options)
            : m.knowledge_private_document_title({}, options);
          if (row.conflict) {
            const both = row.suggest();
            const variants = [
              { key: 'saved', label: m.revisiondesk_current({}, options), text: row.saved },
              { key: 'mine', label: copy.mine, text: row.text },
              ...(both ? [{ key: 'both', label: copy.both, text: both }] : []),
            ];
            return (
              <fieldset key={row.id} className="min-w-0 space-y-2 py-3">
                <legend className="pt-3 font-semibold">{name}</legend>
                <p className="text-muted-foreground whitespace-pre-wrap">
                  {m.knowledge_parallel_base({}, options)} ·{' '}
                  <bdi>
                    {marked && row.starting ? <Passage parts={row.starting} run={marked.run} /> : row.previous || '—'}
                  </bdi>
                </p>
                {marked && <p className="text-muted-foreground">{copy.passage}</p>}
                <RadioGroup
                  aria-label={name}
                  disabled={busy}
                  value={selected.get(row.id) ?? 'saved'}
                  onValueChange={(side) => {
                    if (side === 'mine' || side === 'both' || side === 'saved') choose(row.id, side);
                  }}
                  className="gap-1 sm:grid-cols-2"
                >
                  {variants.map(({ key, label, text }) => (
                    <label
                      key={key}
                      className={`min-w-0 cursor-pointer rounded-lg px-3 pb-2 has-data-checked:bg-muted ${key === 'both' ? 'sm:col-span-2' : ''}`}
                    >
                      <span className="flex min-h-10 items-center gap-2 font-medium">
                        <RadioGroupItem value={key} />
                        {label}
                      </span>
                      <span dir="auto" className="block text-base whitespace-pre-wrap">
                        {marked ? <Passage parts={marked.current} run={marked.run} wording={text} /> : text || '—'}
                      </span>
                    </label>
                  ))}
                </RadioGroup>
              </fieldset>
            );
          }
          return (
            <div key={row.id} className="space-y-2 py-3">
              {row.same ? (
                <p>
                  {name} · {m.noterescue_same({}, options)}
                </p>
              ) : (
                <label className="flex min-h-9 cursor-pointer items-center gap-2 font-semibold max-sm:min-h-11">
                  <Checkbox
                    checked={selected.has(row.id)}
                    disabled={busy}
                    onCheckedChange={(checked) => choose(row.id, checked ? 'mine' : 'saved')}
                  />
                  {following
                    ? m.knowledge_parallel_between({ left: row.position!, right: row.position! + 1 }, options)
                    : row.insert
                      ? m.knowledge_parallel_append({ position: row.position! }, options)
                      : m.knowledge_parallel_use({ name }, options)}
                </label>
              )}
              {marked && !row.same && <p className="text-muted-foreground">{copy.passage}</p>}
              <dl className={row.insert ? 'grid min-w-0 gap-3' : 'grid min-w-0 gap-3 sm:grid-cols-2'}>
                {!row.same && (
                  <div>
                    <dt className="text-muted-foreground">
                      {following
                        ? name
                        : row.insert
                          ? m.knowledge_parallel_last({}, options)
                          : m.revisiondesk_current({}, options)}
                    </dt>
                    <dd dir="auto" className="text-base whitespace-pre-wrap">
                      {marked ? <Passage parts={marked.current} run={marked.run} /> : row.saved || '—'}
                    </dd>
                  </div>
                )}
                <div
                  className={
                    following
                      ? selected.has(row.id)
                        ? 'border-s-2 border-primary bg-muted/50 px-3 py-2'
                        : 'border-s-2 px-3 py-2 text-muted-foreground line-through'
                      : undefined
                  }
                >
                  <dt className="text-muted-foreground">
                    {marked ? copy.mine : m.knowledge_private_your_draft({}, options)}
                  </dt>
                  <dd dir="auto" className="text-base whitespace-pre-wrap">
                    {marked ? <Passage parts={marked.proposed} run={marked.run} /> : row.text || '—'}
                  </dd>
                </div>
                {following && (
                  <div>
                    <dt className="text-muted-foreground">
                      {m.noterescue_block({ position: row.position! + 1 }, options)}
                    </dt>
                    <dd dir="auto" className="text-base whitespace-pre-wrap">
                      {following}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          );
        })}
      </div>
      {rows.length > pageSize && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            className={knowledgeControl}
            type="button"
            variant="outline"
            disabled={busy || !offset}
            onClick={() => setOffset(offset - pageSize)}
          >
            {m.knowledge_backlinks_previous({}, options)}
          </Button>
          {offset + 1}–{Math.min(rows.length, offset + pageSize)} / {rows.length}
          <Button
            className={knowledgeControl}
            type="button"
            variant="outline"
            disabled={busy || offset + pageSize >= rows.length}
            onClick={() => setOffset(offset + pageSize)}
          >
            {m.knowledge_handover_next({}, options)}
          </Button>
        </div>
      )}
      {state === 'failed' && <p role="alert">{m.noterescue_failed({}, options)}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className={knowledgeControl} disabled={busy} onClick={useSelection}>
          {busy
            ? m.noterescue_check({}, options)
            : selected.size
              ? m.noterescue_apply({ count: selected.size }, options)
              : m.knowledge_parallel_saved({}, options)}
        </Button>
        <Button type="button" variant="outline" className={knowledgeControl} onClick={cancel}>
          {m.action_cancel({}, options)}
        </Button>
      </div>
    </div>
  );
}
