import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useLayoutEffect, useRef, useState } from 'react';
import type { DocumentSnapshot } from '@rezics/document';
import { useVisitedTabs } from '@rezics/ui/hooks/use-visited-tabs';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { FileInput, ListPlus } from 'lucide-react';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { downloadLocalBlob } from '../shell/local-download';
import type { MemoDetail, MemoReceipt } from './memo';
import { MemoRows } from './memo-list';
import {
  checklistBody,
  readTemplateFile,
  savedTemplate,
  templateBody,
  templateFile,
  type Template,
} from './memo-template';
import { roundCopy } from './memo-round-copy';
import { starterCopy } from './memo-starter-copy';
import { StarterLibrary } from './memo-starter-library';
import { TemplateReview, type TemplateChoice } from './memo-template-review';
import type { MemoOperations } from './memo-workspace';
import { isKnowledgeId } from './private-knowledge';
import { knowledgeControl, knowledgeSummary, memoShortcut } from './workspace';

type Props = {
  operations: MemoOperations;
  locale: string;
  head: MemoDetail | undefined;
  disabled: boolean;
  editor: () => HTMLElement | false;
  insert: (value: DocumentSnapshot, tags: string[], starter?: boolean) => boolean;
};

export function MemoTemplates(props: Props) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const inserted = useRef(false);
  return (
    <>
      <Button
        ref={trigger}
        variant="ghost"
        className={memoShortcut + ' @4xl:ms-auto'}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={props.disabled}
        onClick={() => {
          if (!props.operations.current()) return;
          inserted.current = false;
          setOpen(true);
        }}
      >
        <ListPlus aria-hidden />
        {m.notes_form_title()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={m.notes_form_title()}
        description={null}
        closeLabel={m.editor_workbench_close()}
        className="sm:max-w-xl"
        finalFocus={() => (inserted.current ? props.editor() : (trigger.current ?? false))}
      >
        {open && (
          <TemplatePicker
            {...props}
            insert={(body, tags, starter) => {
              if (!props.insert(body, tags, starter)) return false;
              inserted.current = true;
              setOpen(false);
              return true;
            }}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

export function TemplatePicker(props: Omit<Props, 'editor'>) {
  const copy = starterCopy();
  const [active, setActive] = useState(props.head ? 'personal' : 'starters');
  const visited = useVisitedTabs(active);
  return (
    <Tabs value={active} onValueChange={(value) => setActive(String(value))} className="min-w-0 gap-4">
      <TabsList
        variant="line"
        aria-label={m.notes_form_title()}
        className="w-full min-h-11 group-data-horizontal/tabs:h-auto"
      >
        <TabsTrigger value="starters" className="h-auto min-h-11 whitespace-normal">
          {copy.starters}
        </TabsTrigger>
        <TabsTrigger value="personal" className="h-auto min-h-11 whitespace-normal">
          {m.tpl_gallery_mine()}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="starters" keepMounted={visited.includes('starters')}>
        <StarterLibrary
          disabled={props.disabled || active !== 'starters'}
          insert={(body) => {
            if (props.disabled || !props.operations.current() || !props.operations.can('create')) return false;
            return props.insert(body, [], true);
          }}
        />
      </TabsContent>
      <TabsContent value="personal" keepMounted={visited.includes('personal')}>
        <PersonalTemplates {...props} disabled={props.disabled || active !== 'personal'} />
      </TabsContent>
    </Tabs>
  );
}

function PersonalTemplates({ operations, locale, head, disabled, insert }: Omit<Props, 'editor'>) {
  const [template, setTemplate] = useState<Template>();
  const [id, setId] = useState('');
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  const file = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | undefined>(undefined);
  const canRead = operations.can('read');

  // Retain the selected prompts across tabs, but never deliver a delayed read from a hidden tab.
  useLayoutEffect(() => {
    if (disabled) setBusy(false);
    return () => request.current?.abort();
  }, [disabled]);
  function exit(message?: string) {
    request.current?.abort();
    setBusy(false);
    setTemplate(undefined);
    setNotice(message);
    requestAnimationFrame(() => {
      menu.current?.focus({ preventScroll: true });
      menu.current?.scrollIntoView({ block: 'start' });
    });
  }

  function deliver(choice: TemplateChoice) {
    if (!operations.current() || disabled || !operations.can('create')) return;
    if (!choice.download) {
      const body = choice.tasks
        ? checklistBody(choice.heading, choice.tasks)
        : templateBody(choice.heading, choice.fields);
      if (!body) return exit(roundCopy().invalid);
      insert(body, choice.tags);
      return;
    }
    try {
      if (!('download' in HTMLAnchorElement.prototype)) throw new Error();
      downloadLocalBlob(
        new Blob([templateFile(choice.fields)], { type: 'text/plain;charset=utf-8' }),
        'memo-template.txt',
      );
      setNotice(m.collection_plan_downloaded());
    } catch {
      setNotice(m.tpl_gallery_download_failed());
    }
  }

  // Selection and delivery both check the active version. A retry never falls back to the visible editor.
  async function choose(source: MemoReceipt | string | File, choice?: TemplateChoice) {
    if (busy || disabled || !operations.current()) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const current = () => !controller.signal.aborted && operations.current();
    setBusy(true);
    setNotice(undefined);
    if (source instanceof File) {
      const result = await readTemplateFile(source).catch(() => undefined);
      if (!current()) return;
      setBusy(false);
      if (result) setTemplate(result);
      else exit(m.notes_form_file_error());
      return;
    }
    const memoId = typeof source === 'string' ? source : source.memoId;
    if (!canRead || !isKnowledgeId(memoId)) return exit(m.knowledge_memo_missing());
    const result = await readWithin(
      (signal) => operations.read({ kind: 'read', memoId, resolveLinks: false }, signal),
      controller.signal,
      20_000,
    ).catch(() => ({ state: 'unavailable' as const }));
    if (!current()) return;
    setBusy(false);
    if (result.state === 'unavailable') {
      if (choice) setNotice(m.knowledge_private_unavailable());
      else exit(m.knowledge_private_unavailable());
      return;
    }
    if (result.state !== 'detail' || result.detail.memoId !== memoId) {
      refresh((n) => n + 1);
      return exit(m.knowledge_memo_missing());
    }
    const next = savedTemplate(typeof source === 'string' ? result.detail : source, result.detail);
    if (next === 'stale' || (choice && JSON.stringify(next) !== JSON.stringify(template))) {
      refresh((n) => n + 1);
      return exit(m.knowledge_memo_stale());
    }
    if (next === 'unsupported') return exit(m.knowledge_memo_insert_unsupported());
    if (next === 'invalid-list') return exit(roundCopy().invalid);
    if (next === 'empty') return exit(m.notes_form_empty());
    if (choice) deliver(choice);
    else setTemplate(next);
  }
  return (
    <div className="min-w-0 text-sm [overflow-wrap:anywhere]">
      <div
        ref={menu}
        tabIndex={-1}
        onClickCapture={() => setNotice(undefined)}
        hidden={!!template}
        className="scroll-mt-40 space-y-2 focus:outline-none"
      >
        {(canRead || !notice) && (
          <p className="text-muted-foreground">
            {canRead ? m.notes_form_scope() + ' ' + roundCopy().scope : m.notes_form_file_error()}
          </p>
        )}
        <div className="flex flex-wrap gap-1">
          {canRead && head && (
            <Button className={knowledgeControl} disabled={busy} onClick={() => void choose(head)}>
              {m.notes_form_open()}
            </Button>
          )}
          <input
            hidden
            type="file"
            accept=".txt"
            ref={file}
            onChange={(event) => {
              const selected = event.target.files?.[0];
              event.target.value = '';
              if (selected) void choose(selected);
            }}
          />
          <Button variant="outline" className={knowledgeControl} disabled={busy} onClick={() => file.current?.click()}>
            <FileInput aria-hidden />
            {m.notes_form_file()}
          </Button>
        </div>
        {canRead && (
          <details>
            <NativeDisclosureSummary className={knowledgeSummary}>{m.notes_form_id()}</NativeDisclosureSummary>
            <div className="flex gap-2 pb-2">
              <Input
                value={id}
                onChange={(event) => {
                  setNotice(undefined);
                  setId(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing && isKnowledgeId(id.trim())) {
                    event.preventDefault();
                    void choose(id.trim());
                  }
                }}
                maxLength={64}
                autoComplete="off"
                spellCheck={false}
                aria-label={m.notes_form_id()}
                disabled={busy}
                className="ui-touch-target min-w-0"
              />
              <Button
                className={knowledgeControl}
                disabled={busy || !isKnowledgeId(id.trim())}
                onClick={() => void choose(id.trim())}
              >
                {m.editor_formatting_open()}
              </Button>
            </div>
          </details>
        )}
        {(busy || notice) && (
          <p className="sticky top-0 z-10 bg-popover py-2" role="status">
            {busy ? m.knowledge_navigation_preparing() : notice}
          </p>
        )}
        {canRead && operations.can('list') && (
          <MemoRows
            hideExcerpts
            list={{ kind: 'active' }}
            operations={operations}
            locale={locale}
            revision={revision}
            disabled={busy}
            select={(row) => {
              if ('memoId' in row) void choose(row);
            }}
          />
        )}
      </div>
      {template && (
        <TemplateReview
          template={template}
          locale={locale}
          busy={busy}
          back={() => exit()}
          notice={busy ? m.knowledge_navigation_preparing() : notice}
          apply={(choice) => (template.source ? void choose(template.source, choice) : deliver(choice))}
        />
      )}
    </div>
  );
}
