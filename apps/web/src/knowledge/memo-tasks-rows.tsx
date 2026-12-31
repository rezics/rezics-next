import { OffsetPageNavigation } from '@rezics/ui/page-navigation';
import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, LoaderCircle } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import { memoCapturedAt, type MemoPage, type MemoSummary } from './memo';
import { memoDate } from './memo-list';
import type { MemoHit } from './memo-match';
import { taskPage, taskPageSize } from './memo-unchecked';
import { taskCopy } from './memo-tasks-copy';
import { readTaskSource, type TaskPage } from './memo-tasks-model';
import type { TaskSave, TaskWriter } from './memo-tasks-save';
import { knowledgeControl } from './workspace';

export type TaskReader = Pick<TaskWriter, 'operations' | 'protectedIds'> & {
  locale: string;
  blocked: boolean;
  open: (row: MemoSummary, hit?: MemoHit) => void;
};

type Group = {
  row: MemoSummary;
  offset: number;
  result?: ReturnType<typeof taskPage> | 'retry';
};

export function SaveStatus({ save }: { save: TaskSave }) {
  switch (save.notice?.state) {
    case 'saved':
      return (
        <p role="status" className="text-sm text-muted-foreground">
          {m.knowledge_private_readback_confirmed()}
        </p>
      );
    case 'saving':
      return (
        <p role="status" className="text-sm text-muted-foreground">
          {m.knowledge_private_saving()}
        </p>
      );
    case 'uncertain':
      return (
        <div role="alert" className="space-y-1 text-sm">
          <p>{m.knowledge_private_save_unconfirmed()}</p>
          <Button className={knowledgeControl} type="button" onClick={save.retry}>
            {m.knowledge_private_retry_exact()}
          </Button>
        </div>
      );
    case 'changed':
      return <p role="alert">{taskCopy().changed}</p>;
    case 'unavailable':
      return <p role="alert">{m.knowledge_private_unavailable()}</p>;
    case 'rejected':
      return <p role="alert">{m.knowledge_memo_rejected()}</p>;
    default:
      return null;
  }
}

type SourceProps = TaskReader & {
  group: Group;
  save: TaskSave;
  includeDone: boolean;
  peers: string[];
  selected: string | undefined;
  remember: (unit: string) => void;
  update: (next: Group) => void;
};

function Source({
  group,
  includeDone,
  save,
  locale,
  operations,
  protectedIds,
  blocked,
  peers,
  selected,
  remember,
  open,
  update,
}: SourceProps) {
  const { row, result } = group;
  const page = typeof result === 'object' ? result : undefined;
  const date = memoCapturedAt(row);
  const id = row.memoId;
  const protectedMemo = protectedIds.includes(id);
  const status = save.notice?.memoId === id;
  const progress = status && (save.notice?.state === 'saving' || save.notice?.state === 'saved');
  const selectedLine = page?.items.find((task) => task.id === selected);
  const latest = page ? { ...row, versionId: page.versionId, revisionId: page.revisionId } : row;
  const move = (offset: number) => {
    save.clear();
    update({ row: latest, offset });
  };
  const completedHere = page && !includeDone ? page.items.filter((item) => item.checked).length : 0;
  const visibleCount = page ? (includeDone ? page.total : page.open + completedHere) : 0;
  const end = page ? page.offset + page.items.length : 0;
  const title = page && !page.startsWithTasks && page.title ? page.title : m.editor_task_list();
  const label = memoDate(date, locale);
  const code = peers.length > 1 ? shortenIdentifier(id, peers) : '';
  const enabled = !blocked && !save.busy && operations.current() && operations.can('read');

  return (
    <li className="min-w-0 py-2">
      <h3 tabIndex={-1} aria-current={selected !== undefined && !selectedLine ? 'true' : undefined}>
        <button
          type="button"
          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md text-start hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default"
          disabled={!enabled || result === 'missing'}
          onClick={() => {
            remember('');
            open(latest);
          }}
        >
          <span className="min-w-0">
            <span className="sr-only">{m.notes_links_follow()} · </span>
            <bdi className="block text-base font-medium">{title}</bdi>
            <span className="block text-sm text-muted-foreground">
              <time dateTime={date}>{label}</time>
              {code && (
                <>
                  {' '}
                  · <bdi className="font-mono text-xs">{code}</bdi>
                </>
              )}
              {page && page.total > 0 && (
                <>
                  {' '}
                  ·{' '}
                  {page.open
                    ? m.notes_tasks_left({ open: page.open, total: page.total })
                    : m.notes_tasks_complete({ total: page.total })}
                </>
              )}
            </span>
          </span>
          {progress ? (
            save.notice?.state === 'saving' ? (
              <LoaderCircle aria-hidden className="size-4 shrink-0 motion-safe:animate-spin" />
            ) : (
              <Check aria-hidden className="size-4 shrink-0" />
            )
          ) : (
            <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
          )}
        </button>
      </h3>
      {status && (
        <div className={progress ? 'sr-only' : undefined}>
          <SaveStatus save={save} />
        </div>
      )}
      {protectedMemo && <p className="text-muted-foreground">{taskCopy().protected}</p>}
      {!result && <p role="status">{m.knowledge_navigation_preparing()}</p>}
      {result === 'retry' && (
        <p role="alert">
          {m.knowledge_private_unavailable()}{' '}
          <Button type="button" className={knowledgeControl} variant="outline" onClick={() => move(group.offset)}>
            {m.knowledge_retry()}
          </Button>
        </p>
      )}
      {result === 'missing' && <p role="status">{m.knowledge_memo_missing()}</p>}
      {result === 'unsupported' && <p role="status">{m.notes_unchecked_hidden()}</p>}
      {page && (
        <>
          {page.updated && !status && <p role="status">{m.notes_unchecked_changed()}</p>}
          {!page.total && <p>{m.notes_unchecked_none()}</p>}
          <ol>
            {page.items.map((task) => {
              const { id: unit, checked, passage, number, parent } = task;
              const text = passage ? passage.text + passage.after : m.notes_find_inspect();
              return (
                <li
                  key={unit}
                  tabIndex={-1}
                  aria-current={selectedLine === task ? 'true' : undefined}
                  className="flex items-center gap-1 rounded-md focus-visible:outline-2 focus-visible:outline-ring aria-current:bg-muted"
                >
                  <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center">
                    <Checkbox
                      checked={checked}
                      aria-disabled={save.busy || undefined}
                      disabled={!operations.can('revise') || protectedMemo || !passage}
                      aria-label={`${title} · ${label} ${code} · #${number} · ${parent ? parent + ' · ' : ''}${text}`}
                      onCheckedChange={() =>
                        save.toggle({
                          row: latest,
                          page,
                          task,
                          settle(receipt) {
                            if (!receipt) return update({ row: latest, offset: page.offset });
                            // Keep this line in place until the next page or refresh. It is also the undo action.
                            const updated: TaskPage = {
                              ...page,
                              ...receipt,
                              updated: false,
                              open: page.open + (checked ? 1 : -1),
                              items: page.items.map((item) => (item === task ? { ...item, checked: !checked } : item)),
                            };
                            update({ row: { ...row, ...receipt }, offset: page.offset, result: updated });
                          },
                        })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    disabled={!enabled}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md py-1.5 pe-1 text-start hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default"
                    onClick={() => {
                      remember(unit);
                      open(latest, passage && { versionId: page.versionId, revisionId: page.revisionId, passage });
                    }}
                  >
                    <span className="sr-only">
                      {m.notes_links_follow()} · {title} · {label} {code} ·{' '}
                    </span>
                    <span className="min-w-0 flex-1">
                      {parent && (
                        <span className="block text-xs text-muted-foreground">
                          {m.notes_find_task_parent({ parent })}
                        </span>
                      )}
                      <bdi className={checked ? 'text-muted-foreground line-through' : ''}>{text}</bdi>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">#{number}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          {/* Completed rows stay available for undo until a move. The next slice then starts between page boundaries. */}
          {completedHere === 0 &&
          page.offset % taskPageSize === 0 &&
          (page.items.length === taskPageSize || end === visibleCount) ? (
            <OffsetPageNavigation
              locale={locale}
              label={title}
              offset={page.offset}
              size={taskPageSize}
              total={visibleCount}
              onOffsetChange={move}
              disabled={save.busy}
            />
          ) : (
            (page.offset > 0 || end < visibleCount) && (
              <div className="flex items-center justify-between">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="ui-touch-target"
                  aria-label={m.notes_unchecked_previous()}
                  disabled={!page.offset || save.busy}
                  onClick={() => move(Math.max(0, page.offset - taskPageSize))}
                >
                  <ChevronLeft aria-hidden className="rtl:rotate-180" />
                </Button>
                <bdi dir="ltr" className="text-muted-foreground tabular-nums">
                  {page.offset + 1}–{end} / {visibleCount}
                </bdi>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="ui-touch-target"
                  aria-label={m.notes_unchecked_next()}
                  disabled={end >= visibleCount || save.busy}
                  onClick={() => move(end - completedHere)}
                >
                  <ChevronRight aria-hidden className="rtl:rotate-180" />
                </Button>
              </div>
            )
          )}
        </>
      )}
    </li>
  );
}

const chunk = 5;

// Ask for a handful of heads sequentially. Keep only short task projections, never the reader's body.
export function TaskRows({
  page,
  includeDone,
  save,
  ...props
}: TaskReader & {
  page: MemoPage;
  includeDone: boolean;
  save: TaskSave;
}) {
  const { operations, locale } = props;
  const [groups, setGroups] = useState<Group[]>(() =>
    page.items.flatMap((row) => ('memoId' in row ? [{ row, offset: 0 }] : [])),
  );
  const [shown, setShown] = useState(chunk);
  const [selected, setSelected] = useState<{ memoId: string; unit: string }>();
  const visible = groups.slice(0, shown);
  const pending = visible.find((group) => !group.result);
  function update(previous: Group, next: Group) {
    setGroups((current) => current.map((item) => (item === previous ? next : item)));
  }

  useEffect(() => {
    if (!pending || !operations.current()) return;
    const controller = new AbortController();
    const { row, offset } = pending;
    void readTaskSource(operations, row.memoId, controller.signal).then((read) => {
      if (controller.signal.aborted || !operations.current() || read.state === 'retired') return;
      const result =
        read.state === 'detail'
          ? taskPage(row, read.detail, offset, includeDone)
          : read.state === 'missing' || read.state === 'stale'
            ? 'missing'
            : 'retry';
      update(pending, { row, offset, result });
    });
    return () => controller.abort();
  }, [operations, pending, includeDone]);

  const dates = groups.map(({ row }) => memoDate(memoCapturedAt(row), locale));
  return (
    <>
      <ol className="divide-y divide-border">
        {visible.map((group, i) => (
          <Source
            {...props}
            key={group.row.memoId}
            group={group}
            includeDone={includeDone}
            save={save}
            selected={selected?.memoId === group.row.memoId ? selected.unit : undefined}
            remember={(unit) => setSelected({ memoId: group.row.memoId, unit })}
            peers={groups.flatMap(({ row }, j) => (dates[j] === dates[i] ? [row.memoId] : []))}
            update={(next) => update(group, next)}
          />
        ))}
      </ol>
      {shown < groups.length && (
        <Button type="button" variant="outline" className={knowledgeControl} onClick={() => setShown(shown + chunk)}>
          {taskCopy().more}{' '}
          <bdi dir="ltr">
            {shown} / {groups.length}
          </bdi>
        </Button>
      )}
    </>
  );
}
