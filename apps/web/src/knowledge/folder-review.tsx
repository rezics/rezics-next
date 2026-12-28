import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Link } from '@tanstack/react-router';
import { Check, Folder, FileText, Link2 } from 'lucide-react';
import { portableWritingLimits } from '../threads/portable-writing';
import { m } from '../paraglide/messages.js';
import { knowledgeControl, KnowledgeDetails, knowledgeSummary, knowledgeActionLink } from './workspace';
import type { FolderSource } from './folder-source';
import { linkKey, pageParent } from './folder-record';
import type { FolderRecovery } from './folder-recovery';
import { displayPath, findingLabels } from './folder-return';
import { missingLinks, type FolderStep } from './folder-plan';
import type { FolderTransfer, ImportStatus } from './folder-transfer';

export function FolderReview({
  source,
  selected,
  change,
  recovery,
  compare,
}: {
  source: FolderSource;
  recovery: FolderRecovery | undefined;
  compare: (path: string, trigger: HTMLButtonElement) => void;
  selected: Set<string>;
  change: (next: Set<string>) => void;
}) {
  const free = source.notes.filter(({ path }) => {
    if (!recovery) return true;
    if (recovery.findings.has(path)) return false;
    for (let parent = pageParent(path); parent; parent = pageParent(parent)) {
      if (recovery.findings.has(parent) && !recovery.verified.has(parent)) return false;
    }
    return true;
  });
  const all = free.every((note) => selected.has(note.path));
  const labels = findingLabels();
  const previous = new Set(recovery?.record.files);
  const notes = source.notes.filter((note) => !recovery?.verified.has(note.path));
  const issues = {
    unsupported: m.knowledge_folder_unsupported(),
    empty: m.notes_import_empty(),
    size: m.thread_portable_error_size({ bytes: portableWritingLimits.fileBytes }),
    expanded: m.notes_import_limit(),
    invalid: m.knowledge_page_import_invalid(),
  };
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <bdi className="font-semibold">{source.name}</bdi>
        {!!free.length && (
          <Button
            className={knowledgeControl}
            variant="ghost"
            onClick={() => change(new Set(all ? [] : [...selected, ...free.map((item) => item.path)]))}
          >
            {all
              ? m.collection_workbench_clear_selection()
              : free.length < notes.length
                ? m.knowledge_folder_eligible()
                : m.knowledge_memo_insert_all()}
          </Button>
        )}
      </div>
      {!!source.notes.length && !notes.length && <p role="status">{m.knowledge_folder_complete()}</p>}
      {!source.notes.length && <p role="status">{m.notes_import_empty()}</p>}
      {!!source.skipped.length && (
        <KnowledgeDetails label={m.notes_import_skipped() + ' (' + source.skipped.length + ')'}>
          <ul className="space-y-2">
            {source.skipped.map(({ path, issue }) => (
              <li key={path}>
                <bdi>{path}</bdi> · <span className="text-muted-foreground">{issues[issue]}</span>
              </li>
            ))}
          </ul>
        </KnowledgeDetails>
      )}
      <ul className="divide-y divide-border border-t border-border">
        {recovery &&
          source.notes.map((note) => {
            if (!recovery.verified.has(note.path)) return null;
            const targets = missingLinks(note, selected, recovery);
            const key = linkKey(note.path);
            return (
              targets.length > 0 && (
                <li key={key}>
                  <label className="flex min-h-11 items-center gap-3">
                    <Checkbox
                      checked={selected.has(key)}
                      onCheckedChange={(checked) => {
                        const next = new Set(selected);
                        if (checked) next.add(key);
                        else next.delete(key);
                        change(next);
                      }}
                    />
                    <span>
                      {m.knowledge_folder_add_links()} · <bdi>{note.path}</bdi> → <bdi>{targets.join(', ')}</bdi>
                    </span>
                  </label>
                </li>
              )
            );
          })}
        {notes.map(({ path, source, links }) => (
          <li key={path} className="py-1">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 ps-1 font-medium">
              <Checkbox
                checked={selected.has(path)}
                onCheckedChange={(checked) => {
                  const next = new Set(selected);
                  if (checked) next.add(path);
                  else next.delete(path);
                  change(next);
                }}
              />
              <span>
                <bdi>{path}</bdi>
                {recovery && (
                  <span className="block text-muted-foreground">
                    {recovery.findings.has(path)
                      ? labels[recovery.findings.get(path)!] + ' · ' + m.knowledge_folder_copy()
                      : previous.has(path)
                        ? m.knowledge_folder_unsaved()
                        : m.knowledge_folder_new()}
                  </span>
                )}
              </span>
            </label>
            <div className="ms-8">
              {(recovery?.findings.get(path) === 'changed' || recovery?.edited.has(path)) && (
                <Button
                  variant="outline"
                  className={knowledgeControl}
                  onClick={(event) => compare(path, event.currentTarget)}
                >
                  {recovery.edited.has(path) ? m.knowledge_folder_check_edited() : m.knowledge_folder_compare()}
                  <span className="sr-only"> · {path}</span>
                </Button>
              )}
              {links.map(({ raw, target, ambiguous }, i) => (
                <p key={i} className="py-0.5 text-sm">
                  <bdi>{raw}</bdi> →{' '}
                  {target && (selected.has(target) || recovery?.verified.has(target)) ? (
                    <bdi className="font-medium">{target}</bdi>
                  ) : (
                    <span className="text-muted-foreground">
                      {ambiguous ? m.knowledge_folder_ambiguous() : m.knowledge_folder_text()}
                    </span>
                  )}
                </p>
              ))}
              <details>
                <NativeDisclosureSummary className={knowledgeSummary + ' text-muted-foreground'}>
                  {m.knowledge_page_import_original()}
                </NativeDisclosureSummary>
                <pre
                  dir="auto"
                  tabIndex={0}
                  className="mb-2 max-h-48 overflow-auto whitespace-pre-wrap border-s-2 border-border ps-3 text-sm"
                >
                  {source}
                </pre>
              </details>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export function PlannedPages({
  steps,
  transfer,
  status,
}: {
  steps: FolderStep[];
  transfer?: FolderTransfer | undefined;
  status?: ImportStatus | undefined;
}) {
  const canOpen = status && !['writing', 'paused', 'retry'].includes(status);
  return (
    <ol className="divide-y divide-border border-y border-border">
      {steps.map(({ path, kind, targets }, i) => {
        const saved = transfer?.saved.get(path);
        const Icon = kind === 'folder' ? Folder : kind === 'links' ? Link2 : FileText;
        return (
          <li key={i} className="flex min-h-11 items-center gap-3 py-1">
            <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              {saved && canOpen ? (
                <Link
                  className={knowledgeActionLink}
                  preload={false}
                  to="/knowledge/notebooks/$notebookId/documents/$documentId"
                  params={{ notebookId: saved.notebookId, documentId: saved.documentId }}
                >
                  <bdi>{displayPath(path)}</bdi>
                </Link>
              ) : (
                <bdi>{displayPath(path)}</bdi>
              )}
              {targets.map((target) => (
                <p className="text-muted-foreground" key={target}>
                  → <bdi>{target}</bdi>
                </p>
              ))}
            </div>
            {saved && <Check aria-label={m.notes_import_saved()} className="size-4 shrink-0" />}
          </li>
        );
      })}
    </ol>
  );
}
