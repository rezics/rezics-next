import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { parallelWriting, type ParallelDraft } from './parallel-writing';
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
        description={m.knowledge_parallel_scope({}, options)}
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
  const [selected, setSelected] = useState(
    () => new Set(plan?.rows.filter((row) => !row.conflict && !row.same).map((row) => row.id)),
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
          const following = row.insert && plan.following;
          const name = row.id
            ? m.noterescue_block({ position: row.position! }, options)
            : m.knowledge_private_document_title({}, options);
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
                    onCheckedChange={(checked) => {
                      const next = new Set(selected);
                      if (checked) next.add(row.id);
                      else next.delete(row.id);
                      setSelected(next);
                      setState('idle');
                    }}
                  />
                  {following
                    ? m.knowledge_parallel_between({ left: row.position!, right: row.position! + 1 }, options)
                    : row.insert
                      ? m.knowledge_parallel_append({ position: row.position! }, options)
                      : m.knowledge_parallel_use({ name }, options)}
                </label>
              )}
              {row.conflict && <p className="font-medium">{m.knowledge_parallel_both({}, options)}</p>}
              {row.conflict && (
                <p className="whitespace-pre-wrap text-muted-foreground">
                  {m.knowledge_parallel_base({}, options)} · <bdi>{row.previous || '—'}</bdi>
                </p>
              )}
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
                      {row.saved || '—'}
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
                  <dt className="text-muted-foreground">{m.knowledge_private_your_draft({}, options)}</dt>
                  <dd dir="auto" className="text-base whitespace-pre-wrap">
                    {row.text || '—'}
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
