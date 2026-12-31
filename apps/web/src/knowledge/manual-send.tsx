import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../search/visited-pages';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { downloadLocalBlob } from '../shell/local-download';
import { outgoingManual, readAcknowledgement } from './manual-file';
import { ManualIds } from './manual-ids';
import type { ManualVisit } from './manual-succession';
import type { KnowledgeCollaborator } from './notebook-collaboration';
import { knowledgeControl } from './workspace';

type Page = { editors: KnowledgeCollaborator[]; positions: CursorPage[]; next: string | null };

export function SendManual({ head, operations, run, checkSource, error, busy }: ManualVisit) {
  const [page, setPage] = useState<Page>();
  const [chosen, setChosen] = useState<KnowledgeCollaborator>();
  const [sent, setSent] = useState(false);
  const [ack, setAck] = useState<Awaited<ReturnType<typeof readAcknowledgement>>>();
  const focus = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (page) focus.current?.focus();
  }, [page, chosen, ack, sent]);
  function load(positions: CursorPage[] = firstCursorPage()) {
    const cursor = positions.at(-1)?.cursor ?? null;
    run(async () => {
      const response = await operations.grants(cursor);
      if (!operations.current()) return;
      if (response.state !== 'ready') {
        setPage(undefined);
        error(m.knowledge_collaboration_unavailable());
        return;
      }
      setPage({
        positions,
        next: response.page.next,
        editors: response.page.collaborators.filter((item) => item.role === 'editor'),
      });
    });
  }
  function prepare(editor: KnowledgeCollaborator) {
    run(async () => {
      setSent(false);
      const result = await operations.download();
      if (!operations.current()) return;
      if (result.state !== 'ready') {
        error(m.knowledge_restore_unavailable());
        return;
      }
      const bytes = outgoingManual(result.bytes, head, editor.accountId);
      if (!bytes) {
        error(m.knowledge_successor_hidden());
        return;
      }
      if (!(await checkSource())) return;
      const latest = await operations.grants(page!.cursor);
      if (!operations.current()) return;
      if (
        latest.state !== 'ready' ||
        !latest.page.collaborators.some((item) => item.accountId === editor.accountId && item.role === 'editor')
      ) {
        setPage(undefined);
        setChosen(undefined);
        error(m.knowledge_successor_stale());
        return;
      }
      downloadLocalBlob(
        new Blob([bytes], { type: 'application/json' }),
        'manual-' + head.documentId + '-' + head.revisionId + '.json',
      );
      setSent(true);
    });
  }
  function check(file: File) {
    run(async () => {
      setAck(null);
      const result = await readAcknowledgement(file, head, chosen!.accountId).catch(() => null);
      if (!result) {
        error(m.knowledge_successor_mismatch());
        return;
      }
      if (await checkSource()) setAck(result);
    });
  }

  return (
    <div ref={focus} tabIndex={-1} className="space-y-3 outline-none">
      {!chosen ? (
        <>
          <p>{m.knowledge_successor_scope()}</p>
          <p>{m.knowledge_successor_choose()}</p>
          {!page ? (
            <Button type="button" className={knowledgeControl} disabled={busy} onClick={() => load()}>
              {m.knowledge_handover_editors()}
            </Button>
          ) : (
            <>
              {!page.editors.length && <p role="status">{m.knowledge_handover_no_editors()}</p>}
              <ul className="divide-y divide-border">
                {page.editors.map((editor) => (
                  <li key={editor.accountId} className="flex flex-wrap items-center justify-between gap-1 py-1">
                    <Button
                      type="button"
                      className={knowledgeControl}
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        error('');
                        setChosen(editor);
                      }}
                    >
                      {editor.identity ? '@' + editor.identity.handle : editor.accountId}
                    </Button>
                    {editor.identity && <ResourceIdentifier full value={editor.accountId} />}
                  </li>
                ))}
              </ul>
              <VisitedPageNavigation
                section={m.knowledge_handover_editors()}
                busy={busy}
                {...cursorPageNavigation(page.positions, page.next, load)}
              />
            </>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className={knowledgeControl}
              disabled={busy}
              onClick={() => {
                error('');
                setChosen(undefined);
                setSent(false);
                setAck(null);
              }}
            >
              {m.notes_transfer_back()}
            </Button>
            <strong>{chosen.identity ? '@' + chosen.identity.handle : m.knowledge_collaboration_editor()}</strong>
            <ResourceIdentifier full value={chosen.accountId} />
          </div>
          {!ack && (
            <>
              {!sent && (
                <>
                  <p>{m.knowledge_successor_consent()}</p>
                  <p>{m.knowledge_successor_omitted()}</p>
                </>
              )}
              <Button type="button" className={knowledgeControl} disabled={busy} onClick={() => prepare(chosen)}>
                {sent ? m.knowledge_transfer_recheck() : m.knowledge_successor_download()}
              </Button>
              {sent && <p role="status">{m.knowledge_successor_wait()}</p>}
              <label className="block space-y-2 border-t border-border pt-3 font-medium">
                <span>{m.knowledge_successor_check()}</span>
                <Input
                  type="file"
                  accept=".json"
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) check(file);
                  }}
                />
              </label>
            </>
          )}
          {ack && (
            <>
              <p role="status" className="font-semibold">
                {m.knowledge_successor_match()}
              </p>
              <ManualIds value={ack} />
              <p>{m.knowledge_successor_exit()}</p>
            </>
          )}
        </>
      )}
    </div>
  );
}
