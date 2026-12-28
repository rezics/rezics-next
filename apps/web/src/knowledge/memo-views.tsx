import { useId, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Bookmark, BookmarkCheck, BookmarkPlus, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { day } from './memo-days';
import type { MemoCriteria } from './memo-return';
import { memoViewName, memoViewNameKey, type MemoView } from './memo-views-access';
import { memoViewCopy } from './memo-views-copy';
import { sameCriteria, type MemoViewList } from './memo-view-list';
import { knowledgeControl } from './workspace';

type Props = {
  list: MemoViewList;
  filters: MemoCriteria | undefined;
  choose: (filters: MemoCriteria) => void;
  locked?: boolean;
};

// The navigation rail is transient on phones. The visit owns the list and all pending commands.
export function MemoViewLinks({ list, filters, choose, locked }: Props) {
  if (!list.views.length) return null;
  const selected = filters && list.views.find((view) => sameCriteria(view.filters, filters));
  return (
    <div className="my-2 min-w-0 border-b border-sidebar-border pb-3">
      <h2 className="px-3 py-1 text-xs font-medium text-muted-foreground">{m.rcv_title()}</h2>
      <ul className="grid min-w-0 gap-1">
        {list.views.map((view) => (
          <li key={view.id} className="min-w-0">
            <button
              type="button"
              className={shellNavigationLinkClass + ' w-full text-start disabled:opacity-50'}
              aria-current={selected?.id === view.id ? 'location' : undefined}
              disabled={locked}
              onClick={() => {
                if (list.access.current()) choose(view.filters);
              }}
            >
              <Bookmark className="size-4 shrink-0" aria-hidden />
              <bdi className="min-w-0 wrap-anywhere">{view.name}</bdi>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function criteriaText({ q, tag, alsoTag, from, until, pinned, tasks, order }: MemoCriteria) {
  return [
    q && '“' + q + '”',
    tag && '#' + tag,
    alsoTag && '#' + alsoTag,
    pinned === undefined ? '' : pinned ? m.notes_workspace_pinned() : memoViewCopy().unpinned,
    tasks && { open: m.notes_tasks_open(), done: m.notes_tasks_done(), any: m.notes_tasks_any() }[tasks],
    from && m.notes_workspace_from() + ' ' + day(from),
    until && m.notes_workspace_through() + ' ' + day(until, -1),
    order === 'oldest' ? m.library_sort_oldest() : m.library_sort_newest(),
  ]
    .filter(Boolean)
    .join(' · ');
}

type Edit = { view: MemoView; remove: boolean } | undefined;

export function MemoViewButton({ list, filters, choose }: Props) {
  const copy = memoViewCopy();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Edit>();
  const [name, setName] = useState('');
  const [replace, setReplace] = useState(false);
  const [saved, setSaved] = useState(false);
  const id = useId();
  const focus = useRef<HTMLInputElement>(null);
  const control = useRef<HTMLButtonElement | null>(null);
  const rows = useRef(new Map<string, HTMLButtonElement>());
  const reload = useRef<HTMLButtonElement>(null);
  const destination = useRef<string | undefined>(undefined);
  const returnToResults = useRef(false);
  const { access, views, status, writable } = list;
  const matched = filters && views.find((view) => sameCriteria(view.filters, filters));
  const canAdd = access.canWrite && !!filters && !matched;
  const label = canAdd ? m.rcv_save() : m.rcv_title();
  const clean = memoViewName(name);
  const valid = !!clean && Array.from(clean).length <= 64 && !/[\p{Cc}\p{Cs}]/u.test(clean);
  const duplicate =
    !!clean && views.some((v) => v.id !== editing?.view.id && memoViewNameKey(clean) === memoViewNameKey(v.name));
  const canReplace = !!(editing && filters && !matched);
  const preview = editing && !(replace && canReplace) ? editing.view.filters : filters;
  const editingAllowed = !editing || views.some((view) => view.id === editing.view.id);
  const busy = status === 'saving';
  const uncertain = status === 'uncertain';
  const reset = (edit?: Edit) => {
    setEditing(edit);
    setName(edit?.view.name ?? '');
    setReplace(false);
    setSaved(false);
  };
  // Editing hides the list. Return to the same row, or its neighbour after removal.
  const focusControl = () =>
    requestAnimationFrame(() => {
      if (!access.current() || !reload.current?.isConnected) return;
      const current = control.current;
      const row = destination.current && rows.current.get(destination.current);
      const target = current?.isConnected && !current.disabled ? current : row || focus.current || reload.current;
      target.focus();
    });
  function start(view: MemoView, remove: boolean) {
    if (!writable) return;
    control.current = null;
    destination.current = view.id;
    reset({ view, remove });
    requestAnimationFrame(() => {
      const element = remove ? document.getElementById(id) : focus.current;
      element?.focus();
      if (!remove) focus.current?.select();
    });
  }
  async function commit(next?: MemoView[]) {
    setSaved(false);
    if (!(await list.save(next))) return;
    reset();
    setSaved(true);
    focusControl();
  }
  function move(index: number, step: number, target: HTMLButtonElement) {
    const next = [...views];
    const to = index + step;
    if (!writable || to < 0 || to >= next.length) return;
    const [view] = next.splice(index, 1);
    next.splice(to, 0, view!);
    control.current = target;
    destination.current = view!.id;
    void commit(next);
  }
  function submit() {
    if (!writable || !editingAllowed) return;
    if (editing?.remove) {
      const index = views.findIndex((view) => view.id === editing.view.id);
      const next = views.filter((view) => view.id !== editing.view.id);
      destination.current = (next[index] ?? next.at(-1))?.id;
      void commit(next);
      return;
    }
    if (!valid || duplicate || !preview) return;
    if (editing) {
      void commit(views.map((v) => (v.id === editing.view.id ? { ...v, name: clean, filters: preview } : v)));
    } else if (canAdd && views.length < 24) {
      const id = crypto.randomUUID();
      destination.current = id;
      control.current = null;
      void commit([...views, { id, name: clean, filters: preview }]);
    }
  }
  function refresh() {
    reset();
    list.refresh();
  }
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="ghost"
        size="sm"
        className="ui-control-sm min-w-0 gap-1 px-1.5"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (!access.current()) return;
          returnToResults.current = false;
          control.current = null;
          if (!busy && !uncertain) reset();
          setOpen(true);
        }}
      >
        {canAdd ? <BookmarkPlus aria-hidden /> : matched ? <BookmarkCheck aria-hidden /> : <Bookmark aria-hidden />}
        {label}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={m.rcv_title()}
        description={copy.private}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => (returnToResults.current || !access.current() ? false : (trigger.current ?? false))}
      >
        <div className="min-w-0 space-y-3 text-sm wrap-anywhere">
          {status === 'reading' ? (
            <p role="status">{m.knowledge_private_preparing()}</p>
          ) : status === 'unavailable' || status === 'conflict' || uncertain ? (
            <div role="alert" className="space-y-2">
              <p>
                {uncertain ? copy.uncertain : status === 'conflict' ? copy.changed : m.knowledge_private_unavailable()}
              </p>
              <div className="flex flex-wrap gap-2">
                {uncertain && (
                  <Button type="button" className={knowledgeControl} onClick={() => void commit()}>
                    {m.changes_retry()}
                  </Button>
                )}
                <Button type="button" variant="outline" className={knowledgeControl} onClick={refresh}>
                  {m.notes_workspace_refresh()}
                </Button>
              </div>
            </div>
          ) : (
            <>
              {busy ? (
                <p role="status">{m.editor_preferences_saving()}</p>
              ) : status === 'failed' ? (
                <p role="alert">{copy.failed}</p>
              ) : saved ? (
                <p role="status">{copy.saved}</p>
              ) : null}
              {editing?.remove ? (
                <div className="space-y-2">
                  <h3 id={id} tabIndex={-1} className="font-semibold">
                    {editing.view.name}
                  </h3>
                  <p>{copy.remove}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="destructive" onClick={submit} disabled={!writable}>
                      {m.rcv_remove()}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        reset();
                        focusControl();
                      }}
                    >
                      {m.action_cancel()}
                    </Button>
                  </div>
                </div>
              ) : (editing || canAdd) && preview ? (
                !editing && views.length >= 24 ? (
                  <p>{copy.limit}</p>
                ) : (
                  <form
                    className="space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      submit();
                    }}
                  >
                    <label htmlFor={id} className="block text-sm font-medium">
                      {m.rcv_name()}
                    </label>
                    <Input
                      ref={focus}
                      id={id}
                      className="ui-touch-target"
                      dir="auto"
                      autoComplete="off"
                      maxLength={128}
                      value={name}
                      disabled={busy}
                      onChange={(e) => {
                        setSaved(false);
                        setName(e.currentTarget.value);
                      }}
                    />
                    {duplicate || (name && !valid) ? (
                      <p role="alert">{duplicate ? m.rcv_duplicate() : copy.invalid}</p>
                    ) : null}
                    {canReplace && (
                      <label className="ui-control flex items-center gap-2">
                        <Checkbox checked={replace} disabled={busy} onCheckedChange={setReplace} />
                        {copy.replace}
                      </label>
                    )}
                    <p className="text-muted-foreground">{criteriaText(preview)}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="submit"
                        className={knowledgeControl}
                        disabled={
                          !writable || duplicate || !valid || (editing && editing.view.name === clean && !replace)
                        }
                      >
                        {editing ? m.rcv_update() : m.rcv_save()}
                      </Button>
                      {editing && (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            reset();
                            focusControl();
                          }}
                        >
                          {m.action_cancel()}
                        </Button>
                      )}
                    </div>
                  </form>
                )
              ) : access.canWrite && !filters ? (
                <p className="text-muted-foreground">{copy.hint}</p>
              ) : null}
              {!editing && (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-muted-foreground">
                      {views.length ? views.length + ' / 24' : m.rcv_empty()}
                    </span>
                    <Button
                      ref={reload}
                      type="button"
                      size="icon"
                      aria-label={m.notes_workspace_refresh()}
                      title={m.notes_workspace_refresh()}
                      className="ui-touch-target"
                      variant="ghost"
                      onClick={refresh}
                      disabled={busy}
                    >
                      <RefreshCw aria-hidden />
                    </Button>
                  </div>
                  <ul className="divide-y divide-border">
                    {views.map((view, index) => (
                      <li key={view.id} className="flex flex-wrap items-center justify-between gap-x-1 py-2">
                        <button
                          type="button"
                          disabled={busy}
                          className="ui-touch-target min-w-0 grow basis-44 space-y-1 rounded-lg p-1.5 text-start wrap-anywhere hover:bg-accent focus-visible:outline-2"
                          ref={(node) => {
                            if (node) rows.current.set(view.id, node);
                            else rows.current.delete(view.id);
                          }}
                          aria-current={matched?.id === view.id ? 'location' : undefined}
                          onClick={() => {
                            if (!access.current()) return;
                            returnToResults.current = true;
                            setOpen(false);
                            choose(view.filters);
                          }}
                        >
                          <span className="flex gap-1.5 font-semibold">
                            {matched?.id === view.id && <BookmarkCheck className="size-4 shrink-0" aria-hidden />}
                            <bdi>{view.name}</bdi>
                          </span>
                          <span className="block text-xs text-muted-foreground">{criteriaText(view.filters)}</span>
                        </button>
                        {access.canWrite && (
                          <div className="flex flex-wrap items-center gap-0.5">
                            {views.length > 1 &&
                              ([-1, 1] as const).map((step) => {
                                const up = step < 0;
                                const text = up ? m.editor_preferences_move_up() : m.editor_preferences_move_down();
                                const Icon = up ? ArrowUp : ArrowDown;
                                return (
                                  <Button
                                    key={step}
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    className="ui-touch-target"
                                    aria-label={text + ' · ' + view.name}
                                    title={text}
                                    disabled={!writable || (up ? index === 0 : index === views.length - 1)}
                                    onClick={(e) => move(index, step, e.currentTarget)}
                                  >
                                    <Icon aria-hidden />
                                  </Button>
                                );
                              })}
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="ui-touch-target"
                              aria-label={m.rcv_update() + ' · ' + view.name}
                              title={m.rcv_update()}
                              disabled={!writable}
                              onClick={() => start(view, false)}
                            >
                              <Pencil aria-hidden />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="ui-touch-target"
                              aria-label={m.rcv_remove() + ' · ' + view.name}
                              title={m.rcv_remove()}
                              disabled={!writable}
                              onClick={() => start(view, true)}
                            >
                              <Trash2 aria-hidden />
                            </Button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      </ResponsiveDialog>
    </>
  );
}
