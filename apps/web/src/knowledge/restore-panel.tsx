import { Link } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { createKnowledgeNavigationFocus } from './navigation-focus';
import {
  knowledgeRestoreMaxBytes,
  type KnowledgeRestoreAddress,
  type KnowledgeRestoreFailure,
} from './restore-transfer';
import { KnowledgeRestoreVisit, type KnowledgeRestoreOperations } from './restore-visit';
import type { KnowledgeTransferSaver } from './transfer-visit';
import { knowledgeControl, KnowledgeDetails, knowledgeLink, KnowledgeValue } from './workspace';

function failureMessage(reason: KnowledgeRestoreFailure, locale: string, bytes: number) {
  const options = { locale: locale as never };
  if (reason === 'too-large')
    return bytes === knowledgeRestoreMaxBytes('notebook')
      ? m.knowledge_restore_backup_too_large({}, options)
      : m.knowledge_restore_too_large({ mib: bytes / (1024 * 1024) }, options);
  if (reason === 'invalid') return m.knowledge_restore_invalid({}, options);
  if (reason === 'denied') return m.knowledge_navigation_denied({}, options);
  return m.knowledge_restore_unavailable({}, options);
}

/** The caller keys the panel by notebook, locale, session and exact platform exposure. */
export function KnowledgeRestorePanel({
  address,
  locale,
  operations,
  canRestore,
  canResume,
  saver,
}: {
  address: KnowledgeRestoreAddress;
  locale: string;
  operations: KnowledgeRestoreOperations;
  canRestore: boolean;
  canResume: boolean;
  saver?: KnowledgeTransferSaver;
}) {
  const options = { locale: locale as never };
  const [visit] = useState(() => new KnowledgeRestoreVisit(address, operations, saver));
  const state = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const [orientation] = useState(createKnowledgeNavigationFocus);
  const input = useRef<HTMLInputElement>(null);
  const chooseButton = useRef<HTMLButtonElement>(null);
  const boundary = useRef<HTMLDivElement>(null);
  const restore = state.restore;
  const isDocument = address.kind === 'document';
  const busy = restore.phase === 'reading' || restore.phase === 'preparing' || restore.phase === 'pending';
  const locked = busy || restore.phase === 'uncertain';
  const label = isDocument ? m.knowledge_restore_document({}, options) : m.knowledge_restore_notebook({}, options);
  const choose = isDocument
    ? m.knowledge_restore_choose_document({}, options)
    : m.knowledge_restore_choose_notebook({}, options);
  const bytes = knowledgeRestoreMaxBytes(address.kind);

  useLayoutEffect(() => {
    const stop = visit.connect();
    return () => {
      orientation.cancel();
      stop();
    };
  }, [visit, orientation]);

  useLayoutEffect(() => {
    if (state.retired) orientation.cancel();
    else if (!busy) orientation.arrive(boundary.current);
  }, [state.retired, restore, busy, orientation]);

  useLayoutEffect(() => {
    const picker = input.current;
    if (!picker) return;
    const cancel = () => orientation.cancel();
    picker.addEventListener('cancel', cancel);
    return () => picker.removeEventListener('cancel', cancel);
  }, [canRestore, state.retired, orientation]);

  function activate(event: MouseEvent<HTMLElement>, action: () => void) {
    orientation.request(event.currentTarget, event.detail === 0, operations.current);
    action();
  }

  if (state.retired) return null;
  const mediaUnavailable = m.content_edition_image_unavailable({}, options);
  return (
    <div className="min-w-0 space-y-3">
      {operations.backup ? (
        <div className="space-y-2">
          <div className="flex min-w-0 flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className={knowledgeControl}
              onClick={() => void visit.exportBackup()}
              disabled={state.backup.phase === 'reading'}
            >
              {m.knowledge_restore_download_backup({}, options)}
            </Button>
            {state.backup.phase === 'saved' || state.backup.phase === 'save-failed' ? (
              <Button type="button" variant="outline" className={knowledgeControl} onClick={() => visit.saveAgain()}>
                {m.knowledge_transfer_save_again({}, options)}
              </Button>
            ) : null}
          </div>
          {state.backup.phase === 'reading' ? <p role="status">{m.knowledge_restore_preparing({}, options)}</p> : null}
          {state.backup.phase === 'saved' ? (
            <p role="status">{m.knowledge_transfer_download_requested({}, options)}</p>
          ) : null}
          {state.backup.phase === 'save-failed' ? (
            <p role="alert">{m.knowledge_transfer_save_failed({}, options)}</p>
          ) : null}
          {state.backup.phase === 'error' ? (
            <p role="alert">{failureMessage(state.backup.reason, locale, knowledgeRestoreMaxBytes('notebook'))}</p>
          ) : null}
        </div>
      ) : null}
      {canRestore ? (
        <KnowledgeDetails label={label}>
          <p className="text-sm text-muted-foreground">
            {isDocument
              ? m.knowledge_restore_document_scope({}, options)
              : m.knowledge_restore_notebook_scope({}, options)}
          </p>
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            tabIndex={-1}
            disabled={locked}
            aria-label={choose}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0] ?? null;
              event.currentTarget.value = '';
              if (file) void visit.select(file);
              else orientation.cancel();
            }}
          />
          <Button
            type="button"
            variant="outline"
            className={knowledgeControl}
            disabled={locked}
            ref={chooseButton}
            onClick={(event) => activate(event, () => input.current?.click())}
          >
            {choose}
          </Button>
          <div
            ref={boundary}
            tabIndex={-1}
            className="min-w-0 space-y-3 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {'title' in restore && (
              <p className="font-medium [overflow-wrap:anywhere]">
                <bdi>{restore.title}</bdi>
              </p>
            )}
            {busy ? <p role="status">{m.knowledge_restore_preparing({}, options)}</p> : null}
            {restore.phase === 'error' ? <p role="alert">{failureMessage(restore.reason, locale, bytes)}</p> : null}
            {restore.phase === 'review' ? (
              <>
                <h3 className="font-semibold">
                  {restore.preview.kind === 'document'
                    ? m.knowledge_restore_document_preview({}, options)
                    : m.knowledge_restore_notebook_preview({}, options)}
                </h3>
                <p className="font-medium [overflow-wrap:anywhere]">
                  <bdi>{restore.preview.title}</bdi>
                </p>
                {restore.preview.kind === 'document' ? (
                  <>
                    <dl className="flex flex-wrap gap-x-6 gap-y-2">
                      {restore.preview.language ? (
                        <KnowledgeValue
                          label={m.knowledge_private_language({}, options)}
                          value={restore.preview.language}
                        />
                      ) : null}
                      <KnowledgeValue label={m.knowledge_licence({}, options)} value={restore.preview.licence} />
                    </dl>
                    <div className="min-w-0 max-h-96 overflow-auto rounded-lg bg-muted/40 p-3">
                      <DocumentBody
                        document={restore.preview.snapshot}
                        visitKey={restore.preview.sha256}
                        locale={locale}
                        renderImage={() => <span>{mediaUnavailable}</span>}
                        renderMedia={() => <span>{mediaUnavailable}</span>}
                      />
                    </div>
                  </>
                ) : (
                  <p className="text-sm">
                    {m.knowledge_restore_document_count({ count: restore.preview.documentCount }, options)}
                  </p>
                )}
                {restore.preparationFailed ? <p role="alert">{m.knowledge_restore_unavailable({}, options)}</p> : null}
                <div className="flex min-w-0 flex-wrap gap-2">
                  <Button
                    type="button"
                    className={knowledgeControl}
                    onClick={(event) => activate(event, () => void visit.confirm())}
                  >
                    {isDocument
                      ? m.knowledge_restore_confirm_document({}, options)
                      : m.knowledge_restore_confirm_notebook({}, options)}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className={knowledgeControl}
                    onClick={() => {
                      orientation.cancel();
                      chooseButton.current?.focus();
                      visit.reset();
                    }}
                  >
                    {m.action_cancel({}, options)}
                  </Button>
                </div>
              </>
            ) : null}
            {restore.phase === 'conflict' ? (
              <>
                <p role="alert">{m.knowledge_restore_conflict({}, options)}</p>
                <Button
                  type="button"
                  variant="outline"
                  className={knowledgeControl}
                  onClick={(event) => activate(event, () => void visit.reviewAgain())}
                >
                  {m.knowledge_restore_review_again({}, options)}
                </Button>
              </>
            ) : null}
            {restore.phase === 'uncertain' ? (
              <>
                <p role="alert">{m.knowledge_restore_uncertain({}, options)}</p>
                <Button
                  type="button"
                  variant="outline"
                  className={knowledgeControl}
                  onClick={(event) => activate(event, () => void visit.retry())}
                >
                  {m.knowledge_restore_retry({}, options)}
                </Button>
              </>
            ) : null}
            {restore.phase === 'done' ? (
              <p role="status">
                {m.knowledge_restore_done({}, options)}
                {canResume ? (
                  <>
                    {' '}
                    {restore.receipt.kind === 'document' ? (
                      <Link
                        to="/knowledge/notebooks/$notebookId/documents/$documentId"
                        params={{
                          notebookId: restore.receipt.value.notebookId,
                          documentId: restore.receipt.value.documentId,
                        }}
                        className={knowledgeLink}
                        preload={false}
                      >
                        {m.knowledge_restore_open_document({}, options)}
                      </Link>
                    ) : (
                      <Link
                        to="/knowledge/notebooks/$notebookId"
                        params={{ notebookId: restore.receipt.value.notebookId }}
                        className={knowledgeLink}
                        preload={false}
                      >
                        {m.knowledge_restore_open_notebook({}, options)}
                      </Link>
                    )}
                  </>
                ) : null}
              </p>
            ) : null}
          </div>
        </KnowledgeDetails>
      ) : null}
    </div>
  );
}
