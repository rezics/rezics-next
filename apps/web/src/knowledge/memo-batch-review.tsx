import { ArrowRight, Check, X } from 'lucide-react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import { memoCapturedAt } from './memo';
import { type BatchRow, tagChange } from './memo-batch';
import { MemoCaptureTimes, memoDate } from './memo-list';
import { knowledgeControl } from './workspace';

export function sourceChoices(labels: string[], first: string) {
  const names = new Map<string, string>();
  for (const label of labels) if (!names.has(label.toLowerCase())) names.set(label.toLowerCase(), label);
  return [
    { value: '', label: first },
    ...Array.from(names, ([value, label]) => ({ value, label: <bdi>{label}</bdi> })),
  ];
}

function Labels({ tags }: { tags: string[] }) {
  return (
    <span className="inline-flex min-w-0 max-w-full flex-wrap gap-1">
      {tags.map((tag) => (
        <bdi key={tag} className="max-w-full rounded-md bg-muted px-2 py-1">
          {tag}
        </bdi>
      ))}
    </span>
  );
}

function explanation(state: BatchRow['state'], change?: ReturnType<typeof tagChange>) {
  switch (state) {
    case 'saved':
      return m.notes_import_saved();
    case 'uncertain':
      return m.notes_batch_uncertain();
    case 'conflict':
      return m.notes_batch_changed();
    case 'rejected':
      return m.notes_batch_rejected();
    case 'failed':
      return m.knowledge_private_unavailable();
    case 'missing':
      return m.knowledge_memo_missing();
  }
  if (change?.skip === 'absent') return m.notes_batch_absent();
  if (change?.skip === 'duplicate') return m.notes_tag_duplicate();
  if (change?.skip === 'full') return m.notes_batch_full();
  if (change?.merge) return m.notes_batch_merge();
  return '';
}

export function BatchReview({
  rows,
  locale,
  from,
  to,
  busy,
  issue,
  update,
  read,
  replay,
}: {
  rows: BatchRow[];
  locale: string;
  from: string;
  to: string;
  busy: boolean;
  issue: BatchRow | undefined;
  update: (row: BatchRow, next?: BatchRow) => void;
  read: (row: BatchRow) => void;
  replay: (row: BatchRow) => void;
}) {
  const peers = identityPeers(
    rows,
    (row) => row.memo.memoId,
    ({ memo }) => [memo.excerpt, memoDate(memoCapturedAt(memo), locale)],
  );
  return (
    <ol className="divide-y divide-border">
      {rows.map((row, index) => {
        const { memo, state, replace } = row;
        const matches = peers.get(memo.memoId);
        const change = to ? tagChange(memo.tags, from || replace || '', to) : undefined;
        const message = explanation(state, change);
        const done = state === 'saved';
        const editable = !state || state === 'fresh';
        return (
          <li
            key={memo.memoId}
            data-tag-issue={issue === row || undefined}
            tabIndex={-1}
            className="space-y-2 py-3 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <span className="text-muted-foreground">{index + 1}. </span>
                <bdi className="font-medium">{memo.excerpt || m.knowledge_memo_body()}</bdi>
                {matches && <span className="ms-1 font-mono text-xs">{shortenIdentifier(memo.memoId, matches)}</span>}
                <p className="mt-1 text-xs text-muted-foreground">
                  <MemoCaptureTimes memo={memo} locale={locale} />
                </p>
              </div>
              {done ? (
                <Check aria-hidden className="size-5" />
              ) : (
                !row.retry && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="ui-touch-target"
                    disabled={busy}
                    aria-label={m.notes_export_remove({ index: index + 1 })}
                    onClick={() => update(row)}
                  >
                    <X aria-hidden />
                  </Button>
                )
              )}
            </div>
            {state === 'fresh' && <p className="font-medium">{m.notes_batch_fresh()}</p>}
            {editable &&
              !from &&
              memo.tags.length === 12 &&
              to &&
              !memo.tags.some((tag) => tag.toLowerCase() === to.toLowerCase()) && (
                <ChoiceField
                  wrap
                  label={m.notes_batch_full_choice()}
                  items={sourceChoices(memo.tags, m.notes_import_skip())}
                  disabled={busy}
                  value={replace ?? ''}
                  onValueChange={(value) => update(row, { ...row, replace: value })}
                />
              )}
            <div className="flex flex-wrap items-center gap-2">
              <Labels tags={memo.tags} />
              {change?.tags && (
                <>
                  {memo.tags.length > 0 && <ArrowRight className="size-4 text-muted-foreground" aria-hidden />}
                  <span className="sr-only">{m.notes_batch_after()}</span>
                  <Labels tags={change.tags} />
                </>
              )}
            </div>
            {message && <p className={editable || done ? 'text-muted-foreground' : 'font-medium'}>{message}</p>}
            {!editable && !done && (
              <Button
                type="button"
                className={knowledgeControl}
                variant="outline"
                disabled={busy}
                onClick={() => (row.retry ? replay(row) : read(row))}
              >
                {row.retry ? m.knowledge_private_retry_exact() : m.notes_week_latest()}
              </Button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
