import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { firstPageCopy } from './first-page-copy';
import { useId, useRef, useState, type ReactNode } from 'react';
import { CircleHelp, Pin, Plus, Tags, X } from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { memoTag, validMemoTag, type MemoOrganization } from './memo';
import { MemoTagChoices, type TagReader } from './memo-tag-choices';
import { knowledgeControl } from './workspace';

export function MemoHelp({
  writable,
  searchable,
  canDevelop,
  trash,
}: {
  writable: boolean;
  searchable: boolean;
  canDevelop: boolean;
  trash: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = m.notes_workspace_help();
  if (!writable && !searchable && !canDevelop && !trash) return null;
  return (
    <>
      <Button
        ref={trigger}
        variant="ghost"
        size="icon"
        className="ui-touch-target"
        aria-label={title}
        title={title}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <CircleHelp aria-hidden />
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        finalFocus={() => trigger.current ?? false}
        closeLabel={m.editor_workbench_close()}
      >
        <div className="space-y-4 text-sm leading-relaxed">
          {writable && (
            <div>
              <h3 className="font-semibold">{m.knowledge_memo_private()}</h3>
              <p>{m.notes_workspace_help_save()}</p>
            </div>
          )}
          {searchable && (
            <div>
              <h3 className="font-semibold">{m.notes_workspace_search()}</h3>
              <p>{m.notes_workspace_help_search()}</p>
              {writable && <p>{m.notes_daily_hint()}</p>}
            </div>
          )}
          {canDevelop && (
            <div>
              <h3 className="font-semibold">{m.rw_knowledge_notebooks()}</h3>
              <p>{firstPageCopy().develop}</p>
            </div>
          )}
          {trash && (
            <div>
              <h3 className="font-semibold">{m.knowledge_memo_trash()}</h3>
              <p>{m.notes_workspace_recovery()}</p>
            </div>
          )}
        </div>
      </ResponsiveDialog>
    </>
  );
}

export type OrganizationDraft = MemoOrganization & { input: string };
export function organize(source?: MemoOrganization): OrganizationDraft {
  return { pinned: source?.pinned ?? false, tags: source?.tags ?? [], input: '' };
}

export function pendingTag({ input, tags }: OrganizationDraft) {
  const tag = memoTag(input);
  if (!tag) return '';
  if (!validMemoTag(tag) || tags.length >= 12 || tags.some((existing) => existing.toLowerCase() === tag.toLowerCase()))
    return null;
  return tag;
}

export function MemoLabels({ value }: { value: MemoOrganization }) {
  if (!value.pinned && !value.tags.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-sm">
      {value.pinned && (
        <span className="inline-flex items-center gap-1">
          <Pin aria-hidden className="size-3.5 fill-current" />
          {m.notes_workspace_pinned()}
        </span>
      )}
      {value.tags.map((tag) => (
        <bdi className="rounded-md bg-muted px-2 py-1" key={tag}>
          {tag}
        </bdi>
      ))}
    </div>
  );
}

export function MemoOrganizationEditor({
  value,
  update,
  changed,
  reader,
  revision,
  pause,
  disabled,
}: {
  value: OrganizationDraft;
  update: (value: OrganizationDraft) => void;
  changed: boolean;
  reader?: TagReader | undefined;
  revision?: number;
  pause?: ReactNode;
  disabled: boolean;
}) {
  const [composing, setComposing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const tagsButton = useRef<HTMLButtonElement>(null);
  const error = useId();
  const field = useRef<HTMLInputElement>(null);
  const tag = pendingTag(value);
  const duplicate =
    tag === null && value.tags.some((item) => item.toLowerCase() === memoTag(value.input).toLowerCase());
  const add = (label = tag) => {
    if (!label || disabled || !pendingTag({ ...value, input: label })) return;
    update({ ...value, tags: [...value.tags, label], input: '' });
    field.current?.focus();
  };
  return (
    <div className="space-y-1">
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        <Button
          type="button"
          variant={value.pinned ? 'secondary' : 'ghost'}
          aria-pressed={value.pinned}
          disabled={disabled}
          className={knowledgeControl}
          onClick={() => update({ ...value, pinned: !value.pinned })}
        >
          <Pin aria-hidden className={value.pinned ? 'fill-current' : ''} />
          {value.pinned ? m.notes_workspace_unpin() : m.notes_workspace_pin()}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={disabled}
          ref={tagsButton}
          aria-haspopup="dialog"
          aria-expanded={expanded}
          className={knowledgeControl}
          onClick={() => setExpanded(true)}
        >
          <Tags aria-hidden />
          {m.notes_workspace_tags()}
        </Button>
        {pause}
        {value.tags.map((entry) => (
          <bdi key={entry} className="max-w-full rounded-md bg-muted px-2 py-1 text-sm [overflow-wrap:anywhere]">
            {entry}
          </bdi>
        ))}
      </div>
      {changed && !disabled && !value.input && (
        <p className="px-2 text-sm text-muted-foreground">{m.notes_workspace_organize()}</p>
      )}
      {value.input && (
        <p className="text-sm text-muted-foreground">
          <bdi>{value.input}</bdi> · {tag === null ? m.notes_workspace_tag_error() : m.notes_workspace_organize()}
        </p>
      )}
      <Dialog
        open={expanded}
        onOpenChange={(next) => {
          setExpanded(next);
          if (!next) setComposing(false);
        }}
      >
        <DialogContent
          initialFocus={() => (field.current?.disabled ? true : (field.current ?? true))}
          finalFocus={tagsButton}
          className="gap-3"
        >
          <DialogTitle>{m.notes_workspace_tags()}</DialogTitle>
          <div className="flex flex-wrap gap-1">
            {value.tags.map((entry, index) => (
              <Button
                type="button"
                key={entry}
                variant="secondary"
                className={knowledgeControl + ' max-w-full'}
                aria-label={m.notes_workspace_remove({ tag: entry })}
                disabled={disabled}
                onClick={() => {
                  update({ ...value, tags: value.tags.filter((_, i) => i !== index) });
                  field.current?.focus();
                }}
              >
                <bdi className="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{entry}</bdi>
                <X aria-hidden />
              </Button>
            ))}
          </div>
          <div>
            <div className="flex gap-2">
              <Input
                ref={field}
                maxLength={96}
                autoComplete="off"
                spellCheck={false}
                placeholder={m.notes_workspace_tag()}
                aria-label={m.notes_workspace_tag()}
                aria-invalid={tag === null}
                aria-describedby={tag === null ? error : undefined}
                value={value.input}
                disabled={disabled || value.tags.length >= 12}
                onCompositionStart={() => setComposing(true)}
                onCompositionEnd={() => setComposing(false)}
                onChange={(event) => update({ ...value, input: event.currentTarget.value })}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    add();
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    update({ ...value, input: '' });
                    setExpanded(false);
                  }
                }}
              />
              {reader && tag === null && value.input ? (
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="ui-touch-target"
                  disabled={disabled}
                  aria-label={m.books_discovery_clear_input()}
                  onClick={() => {
                    update({ ...value, input: '' });
                    field.current?.focus();
                  }}
                >
                  <X aria-hidden />
                </Button>
              ) : (
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="ui-touch-target"
                  disabled={disabled || !tag}
                  aria-label={m.notes_workspace_add()}
                  onClick={() => add()}
                >
                  <Plus aria-hidden />
                </Button>
              )}
            </div>
            <p id={error} role={tag === null ? 'alert' : undefined} className="py-1 text-sm text-muted-foreground">
              {duplicate
                ? m.notes_tag_duplicate()
                : tag === null || value.tags.length === 12
                  ? m.notes_workspace_tag_error()
                  : reader && tag
                    ? m.notes_tag_choose()
                    : m.notes_workspace_organize()}
            </p>
            {reader && expanded && !disabled && !composing && value.tags.length < 12 && (
              <MemoTagChoices key={revision} reader={reader} input={value.input} selected={value.tags} choose={add} />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
