import { serializeDocument } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Link } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { downloadLocalBlob } from '../shell/local-download';
import { incomingManual, manualAcknowledgement, sameManual } from './manual-file';
import { ManualIds } from './manual-ids';
import type { ManualVisit } from './manual-succession';
import { withInstructions } from './notebook-handover';
import type { KnowledgePrivateVisitRead } from './private-server';
import type { KnowledgePrivateHead } from './private-knowledge';
import { useKnowledgeNavigationReturn } from './navigation-return-link';
import { KnowledgeRestoreVisit } from './restore-visit';
import { knowledgeActionLink, knowledgeControl } from './workspace';

type Revision = Parameters<ManualVisit['operations']['destination']['revise']>[0];
type Initial = Extract<KnowledgePrivateVisitRead, { state: 'ready' }>;

export function ReceiveManual(props: ManualVisit) {
  const { head, expected, operations, checkSource, busy, run, error, pending } = props;
  const [visit] = useState(() => new KnowledgeRestoreVisit({ kind: 'notebook' }, operations.restore));
  const { restore, retired } = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const [title, setTitle] = useState('');
  const [digest, setDigest] = useState('');
  const boundary = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => visit.connect(), [visit]);
  useLayoutEffect(() => {
    if (restore.phase !== 'idle') boundary.current?.focus();
  }, [restore.phase]);
  const ready =
    restore.phase === 'review' &&
    restore.preview.kind === 'notebook' &&
    restore.preview.sha256 === digest &&
    restore.preview.documentCount === 1 &&
    restore.preview.title === title.trim() &&
    restore.preview.subjectId === head.placement?.notebookSubjectId;
  function review(file: File) {
    run(async () => {
      const backup = await incomingManual(file, head, title.trim()).catch(() => null);
      if (!backup) {
        error(m.knowledge_successor_mismatch());
        return;
      }
      if (!(await checkSource())) return;
      setDigest(backup.sha256);
      await visit.select(new Blob([backup.bytes]));
    });
  }
  function create(retry: boolean) {
    run(async () => {
      if ((!retry && !ready) || !(await checkSource())) return;
      pending(true);
      if (retry) await visit.retry();
      else await visit.confirm();
      if (operations.current()) pending(visit.snapshot().restore.phase === 'uncertain');
    });
  }
  if (retired) return <p role="alert">{m.knowledge_private_retired()}</p>;
  return (
    <div className="space-y-3 outline-none" ref={boundary} tabIndex={-1}>
      {restore.phase === 'done' ? (
        <NewManual
          {...props}
          notebookId={restore.receipt.value.notebookId}
          structure={restore.receipt.value.structureRevisionId}
          title={title.trim()}
        />
      ) : restore.phase === 'uncertain' ? (
        <>
          <p role="alert">{m.knowledge_restore_uncertain()}</p>
          <Button type="button" className={knowledgeControl} disabled={busy} onClick={() => create(true)}>
            {m.knowledge_restore_retry()}
          </Button>
        </>
      ) : ready ? (
        <>
          <p className="font-semibold">
            {m.knowledge_private_notebook_title()} · <bdi>{title.trim()}</bdi>
          </p>
          <p>{m.knowledge_successor_accept()}</p>
          {restore.phase === 'review' && restore.preparationFailed && (
            <p role="alert">{m.knowledge_restore_unavailable()}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" className={knowledgeControl} disabled={busy} onClick={() => create(false)}>
              {m.knowledge_successor_create()}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={knowledgeControl}
              disabled={busy}
              onClick={() => {
                visit.reset();
                error('');
              }}
            >
              {m.action_cancel()}
            </Button>
          </div>
        </>
      ) : (
        !busy && (
          <>
            <p>{m.knowledge_successor_scope()}</p>
            <p>{m.knowledge_successor_incoming()}</p>
            <ResourceIdentifier value={expected.viewer} full />
            <label className="block space-y-1">
              <span>{m.knowledge_private_notebook_title()}</span>
              <Input value={title} maxLength={256} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="block space-y-1">
              <span>{m.knowledge_successor_file()}</span>
              <Input
                type="file"
                accept=".json"
                disabled={!title.trim()}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) review(file);
                }}
              />
            </label>
            {restore.phase !== 'idle' && <p role="alert">{m.knowledge_restore_unavailable()}</p>}
          </>
        )
      )}
    </div>
  );
}

function NewManual({
  head,
  notebookId,
  structure,
  title,
  operations,
  expected,
  error,
  busy,
  run,
  checkSource,
  pending,
}: ManualVisit & { notebookId: string; structure: string; title: string }) {
  const returning = useKnowledgeNavigationReturn();
  const [initial, setInitial] = useState<Initial>();
  const [text, setText] = useState('');
  const [retry, setRetry] = useState<Revision>();
  const [receipt, setReceipt] = useState<string>();
  const [verified, setVerified] = useState<KnowledgePrivateHead>();
  const [returned, setReturned] = useState(false);
  const focus = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    focus.current?.focus();
  }, [initial, receipt, verified]);
  const { destination, current } = operations;
  function open() {
    run(async () => {
      const outline = await destination.readOutline({ notebookId, parentPlacementId: null, cursor: null }, expected);
      if (!current()) return;
      if (
        outline.state !== 'ready' ||
        outline.page.notebookId !== notebookId ||
        outline.page.structureRevisionId !== structure ||
        outline.page.next ||
        outline.page.placements.length !== 1 ||
        notebookId === head.notebookId
      ) {
        error(m.knowledge_transfer_readback_failed());
        return;
      }
      const placement = outline.page.placements[0]!;
      const result = await destination.read({ notebookId, documentId: placement.documentId }, expected);
      if (!current()) return;
      if (
        result.state !== 'ready' ||
        result.viewer !== expected.viewer ||
        result.head.notebookId !== notebookId ||
        result.head.documentId !== placement.documentId ||
        result.head.placement?.placementId !== placement.placementId ||
        result.head.placement.structureRevisionId !== structure ||
        result.head.placement.notebookTitle !== title ||
        !sameManual(head, result.head)
      ) {
        error(m.knowledge_transfer_readback_failed());
        return;
      }
      setInitial(result);
    });
  }

  async function verify(revisionId: string, body: Revision['body']) {
    const result = await destination.read({ notebookId, documentId: initial!.head.documentId }, expected);
    if (!current()) return;
    if (
      result.state !== 'ready' ||
      result.head.revisionId !== revisionId ||
      result.viewer !== expected.viewer ||
      serializeDocument(result.head.body) !== serializeDocument(body)
    ) {
      error(m.knowledge_private_readback_failed());
      return;
    }
    setVerified(result.head);
  }
  function save() {
    run(async () => {
      const { head: copy, credential } = initial!;
      let intent = retry;
      if (!intent) {
        const body = withInstructions(copy.body, text.trim());
        if (!body) {
          error(m.knowledge_memo_insert_large());
          return;
        }
        intent = {
          title: copy.title,
          licence: copy.licence,
          subjectIds: copy.subjectIds,
          language: copy.language,
          body,
          references: copy.references ?? [],
          documentId: copy.documentId,
          expectedHeadRevisionId: copy.revisionId,
          idempotencyKey: crypto.randomUUID(),
          binding: { ...expected, credential },
        };
      }
      pending(true);
      const result = await destination.revise(intent).catch(() => ({ state: 'uncertain' as const }));
      if (!current()) return;
      if (
        result.state === 'uncertain' ||
        result.state === 'unavailable' ||
        (result.state === 'acknowledged' && result.receipt.documentId !== intent.documentId)
      ) {
        setRetry(intent);
        return;
      }
      pending(false);
      if (result.state !== 'acknowledged') {
        setRetry(undefined);
        error(m.knowledge_successor_recheck());
        return;
      }
      setRetry(intent);
      setReceipt(result.receipt.revisionId);
      await verify(result.receipt.revisionId, intent.body);
    });
  }
  function acknowledge() {
    run(async () => {
      if (!(await checkSource())) return;
      const latest = await destination.read({ notebookId, documentId: verified!.documentId }, expected);
      if (!current()) return;
      if (latest.state !== 'ready' || latest.head.revisionId !== verified!.revisionId) {
        error(m.knowledge_successor_recheck());
        return;
      }
      const bytes = manualAcknowledgement(head, initial!.head, verified!);
      downloadLocalBlob(
        new Blob([bytes], { type: 'application/json' }),
        'ack-' + head.documentId + '-' + head.revisionId + '.json',
      );
      setReturned(true);
    });
  }
  return (
    <div className="space-y-3 border-t border-border pt-3 outline-none" tabIndex={-1} ref={focus}>
      <p className="font-semibold">
        {m.knowledge_restore_done()} <bdi>{title}</bdi>
      </p>
      {!initial ? (
        <>
          <ResourceIdentifier value={notebookId} full />
          <Link
            to="/knowledge/notebooks/$notebookId"
            params={{ notebookId }}
            className={knowledgeActionLink}
            preload={false}
          >
            {m.knowledge_restore_open_notebook()}
          </Link>
          <div>
            <Button type="button" className={knowledgeControl} disabled={busy} onClick={open}>
              {m.knowledge_private_reread()}
            </Button>
          </div>
        </>
      ) : (
        <>
          <ManualIds value={verified ?? initial.head} />
          {verified ? (
            <>
              <p>{m.knowledge_successor_return()}</p>
              <Button type="button" className={knowledgeControl} disabled={busy} onClick={acknowledge}>
                {m.knowledge_successor_ack()}
              </Button>
            </>
          ) : receipt ? (
            <Button
              type="button"
              className={knowledgeControl}
              disabled={busy}
              onClick={() => run(() => verify(receipt, retry!.body))}
            >
              {m.knowledge_private_reread()}
            </Button>
          ) : (
            <>
              <label className="block space-y-1">
                <span>{m.knowledge_successor_first()}</span>
                <Textarea
                  maxLength={4000}
                  disabled={busy || !!retry}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </label>
              {retry && <p role="alert">{m.knowledge_private_save_unconfirmed()}</p>}
              <Button type="button" className={knowledgeControl} disabled={busy || !text.trim()} onClick={save}>
                {retry ? m.knowledge_private_retry_save() : m.knowledge_successor_save()}
              </Button>
            </>
          )}
          {!busy && (!text.trim() || receipt) && (
            <div>
              <Link
                to="/knowledge/notebooks/$notebookId/documents/$documentId"
                params={{ notebookId, documentId: initial.head.documentId }}
                onClick={(event) => {
                  if (
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.altKey ||
                    event.shiftKey ||
                    !current()
                  )
                    return;
                  // The one root placement was read from the new owner's outline. Return there,
                  // never to the collaborator's reading of the original.
                  returning.save(
                    operations.destinationBinding,
                    { notebookId, documentId: initial.head.documentId },
                    {
                      request: { kind: 'outline', notebookId, parentPlacementId: null },
                      breadcrumbs: [],
                      structureRevisionId: structure,
                    },
                    initial.head.placement!.placementId,
                  );
                }}
                className={knowledgeActionLink}
                preload={false}
              >
                {m.knowledge_restore_open_document()}
              </Link>
              {returned && <p role="status">{m.knowledge_successor_exit()}</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
