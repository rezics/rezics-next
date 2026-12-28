import { useId, useMemo, useRef, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { choiceGroupClass, choiceItemClass } from '@rezics/ui/choice-controls';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { m } from '../paraglide/messages.js';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { advanceTrail } from '../search/visited-pages';
import { firstMemos } from './memo-return';
import { useMemoWindow } from './memo-window';
import { taskCopy } from './memo-tasks-copy';
import { SaveStatus, TaskRows, type TaskReader } from './memo-tasks-rows';
import { useTaskSave, type TaskWriter } from './memo-tasks-save';
import { knowledgeControl } from './workspace';

type Props = TaskReader & TaskWriter & { revision: number };

export function MemoTasks(props: Props) {
  if (!props.operations.current() || !props.operations.can('search') || !props.operations.can('read')) {
    return <p>{m.knowledge_private_unavailable()}</p>;
  }
  return <Inbox {...props} />;
}

function Inbox({ revision, onSaved, onPending, entry, changeEntry, ...reader }: Props) {
  const { operations, locale, protectedIds } = reader;
  const [request, setRequest] = useState(() => firstMemos({ tasks: 'open' }));
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const visit = useId();
  const copy = taskCopy();
  const { filters, trail, cursor } = request;
  const includeDone = filters.tasks === 'any';
  const save = useTaskSave({ operations, protectedIds, entry, changeEntry, onPending, onSaved }, () => {
    setRequest(firstMemos({ tasks: 'open' }));
    requestAnimationFrame(() => input.current?.focus());
  });
  const { active, pause } = useMemoWindow(request, revision, operations, 'search', undefined, true);
  const result = active?.result;
  const page = typeof result === 'object' ? result : undefined;
  const title = m.notes_tasks_title();
  const busy = save.busy;

  useRegisterHeaderSearchPreset(
    useMemo(
      () => ({
        isCurrent: operations.current,
        list: {
          label: copy.search,
          scopeLabel: title,
          compactPlaceholder: copy.search,
          maxLength: 128,
          spellCheck: false,
          query: filters.q ?? '',
          draftKey: visit,
          disabled: busy,
          onSubmit(value: string) {
            if (busy || !operations.current()) return;
            const q = value.trim();
            setRequest(firstMemos({ tasks: filters.tasks ?? 'open', ...(q && { q }) }));
          },
        },
      }),
      [operations, title, copy.search, filters, visit, busy],
    ),
  );

  const navigation = (
    <VisitedPageNavigation
      section={title}
      current={cursor}
      offered={page?.next}
      busy={busy}
      locale={locale}
      trail={trail}
      onSelect={(target, action) => {
        save.clear();
        setRequest({ filters, cursor: target, trail: advanceTrail(trail, cursor, target, action) });
        heading.current?.focus();
      }}
    />
  );

  return (
    <section className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-1">
        <h2 ref={heading} tabIndex={-1} className="me-auto scroll-mt-28 text-xl font-semibold">
          {title}
        </h2>
        <ToggleGroup
          value={[includeDone ? 'any' : 'open']}
          aria-label={title}
          spacing={0}
          className={choiceGroupClass}
          disabled={busy}
          variant="outline"
          onValueChange={([tasks]) => {
            if (tasks !== 'open' && tasks !== 'any') return;
            save.clear();
            setRequest(firstMemos({ ...filters, tasks }));
          }}
        >
          <ToggleGroupItem value="open" className={choiceItemClass}>
            {copy.open}
          </ToggleGroupItem>
          <ToggleGroupItem value="any" className={choiceItemClass}>
            {copy.all}
          </ToggleGroupItem>
        </ToggleGroup>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ui-touch-target"
          aria-label={m.notes_workspace_refresh()}
          title={m.notes_workspace_refresh()}
          disabled={busy}
          onClick={() => {
            save.clear();
            setRequest(firstMemos(filters));
          }}
        >
          <RefreshCw aria-hidden />
        </Button>
      </div>
      {operations.can('create') && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save.create();
          }}
        >
          <div className="flex items-end gap-1.5">
            <Textarea
              ref={input}
              value={save.entry}
              readOnly={busy}
              rows={1}
              className="max-h-44 min-h-11 flex-1 py-2.5"
              aria-label={copy.input}
              placeholder={copy.input}
              aria-invalid={save.invalid}
              onChange={(event) => save.change(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.stopPropagation();
                  save.create();
                }
              }}
            />
            <Button
              className={knowledgeControl + ' min-h-11'}
              type="submit"
              aria-label={copy.add}
              disabled={!save.entry.trim() || save.invalid || busy}
            >
              <Plus aria-hidden />
              {copy.add}
            </Button>
          </div>
          {save.invalid ? (
            <p role="alert">{copy.limit}</p>
          ) : (
            save.entry.trim() && <p className="mt-1 text-muted-foreground">{copy.help}</p>
          )}
        </form>
      )}
      {(!save.notice?.memoId ||
        !page?.items.some((item) => 'memoId' in item && item.memoId === save.notice?.memoId)) && (
        <SaveStatus save={save} />
      )}
      {reader.blocked && !busy && <p className="text-muted-foreground">{m.notes_unchecked_busy()}</p>}
      {!result || result === 'searching' ? (
        <div role="status">
          {m.notes_find_searching()}{' '}
          <Button type="button" variant="ghost" className={knowledgeControl} onClick={pause}>
            {m.notes_find_pause()}
          </Button>
        </div>
      ) : page ? (
        <>
          {!page.items.length && (
            <p role="status">
              {page.next
                ? m.notes_workspace_continue()
                : cursor
                  ? m.knowledge_memo_page_empty()
                  : includeDone
                    ? copy.empty
                    : m.notes_tasks_empty()}
            </p>
          )}
          <TaskRows {...reader} includeDone={includeDone} save={save} page={page} />
          {navigation}
        </>
      ) : (
        <div role="alert">
          <p>
            {result === 'paused'
              ? m.notes_find_incomplete()
              : result === 'stale'
                ? m.knowledge_memo_stale()
                : m.knowledge_private_unavailable()}
          </p>
          <Button
            variant="outline"
            type="button"
            className={knowledgeControl}
            onClick={() => setRequest(result === 'stale' ? firstMemos(filters) : { ...active!.position })}
          >
            {result === 'paused' ? m.notes_find_continue() : m.knowledge_retry()}
          </Button>
        </div>
      )}
    </section>
  );
}
