import { ManualIds } from './manual-ids';
import { documentTextOutsideSpoilers } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { ManualInventory } from './manual-inventory';
import type { KnowledgePrivateOperations } from './private-page';
import type { KnowledgePrivateHead } from './private-knowledge';
import { knowledgeControl } from './workspace';
import { useManualOperations, type ManualOperations } from './manual-operations';
import { SendManual } from './manual-send';
import { ReceiveManual } from './manual-receive';

type Props = {
  head: KnowledgePrivateHead;
  role: 'owner' | 'editor';
  csrfToken: string;
  read: KnowledgePrivateOperations['read'];
  readOutline: KnowledgePrivateOperations['readOutline'];
  destination: ManualOperations['destination'];
  disabled: boolean;
  retire: (reason: 'denied') => void;
  pending: (value: boolean) => void;
};
export type ManualVisit = {
  head: KnowledgePrivateHead;
  expected: { viewer: string; csrfToken: string };
  operations: ManualOperations;
  checkSource: () => Promise<boolean>;
  busy: boolean;
  run: (work: () => Promise<void>) => void;
  error: (message: string) => void;
  pending: Props['pending'];
};

export function ManualSuccession(props: Props & { fixture?: ManualOperations | undefined }) {
  if (props.fixture) return <Entry {...props} operations={props.fixture} />;
  return <Live {...props} />;
}
function Live(props: Props) {
  const operations = useManualOperations(props.head, props.csrfToken, props.role, props.destination);
  return operations ? <Entry {...props} operations={operations} /> : null;
}

function Entry({
  head,
  role,
  operations,
  csrfToken,
  read,
  readOutline,
  disabled,
  retire,
  pending,
}: Props & { operations: ManualOperations }) {
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [locked, setLocked] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const warning = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (leaving) warning.current?.focus();
  }, [leaving]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const live = useRef(false);
  const running = useRef(false);
  const alert = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      pending(false);
    };
  }, [pending]);
  useLayoutEffect(() => {
    if (!busy && error) alert.current?.focus();
  }, [error, busy]);
  const owner = role === 'owner';
  const title = owner ? m.knowledge_successor_send() : m.knowledge_successor_receive();
  const expected = { viewer: head.accountId, csrfToken };
  const current = () => live.current && operations.current();
  if (!head.placement || !head.sha256) return null;
  const visit: ManualVisit = {
    head,
    expected,
    operations: { ...operations, current },
    busy,
    error: setError,
    pending(value) {
      setLeaving(false);
      setLocked(value);
      pending(value);
    },
    async checkSource() {
      if (!current()) return false;
      const role = await operations.role();
      if (!role || role === 'denied') {
        if (current() && role === 'denied') retire('denied');
        else if (current()) setError(m.knowledge_successor_stale());
        return false;
      }
      if (!current()) return false;
      const result = await read({ notebookId: head.notebookId, documentId: head.documentId }, expected);
      if (!current()) return false;
      if (result.state !== 'ready') {
        if (result.state === 'unavailable') setError(m.knowledge_restore_unavailable());
        else retire('denied');
        return false;
      }
      if (
        result.viewer !== head.accountId ||
        result.csrfToken !== csrfToken ||
        result.head.notebookId !== head.notebookId ||
        result.head.documentId !== head.documentId ||
        result.head.revisionId !== head.revisionId ||
        result.head.sha256 !== head.sha256 ||
        result.head.placement?.placementId !== head.placement?.placementId ||
        result.head.publicationId !== head.publicationId
      ) {
        setError(m.knowledge_successor_stale());
        return false;
      }
      return true;
    },
    run(work) {
      if (!current() || running.current) return;
      running.current = true;
      setError('');
      setBusy(true);
      void work()
        .catch(() => {
          if (current()) setError(m.knowledge_restore_unavailable());
        })
        .finally(() => {
          running.current = false;
          if (current()) setBusy(false);
        });
    },
  };
  return (
    <>
      <Button
        ref={opener}
        type="button"
        variant="outline"
        className={knowledgeControl}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => {
          setError('');
          setOpen(true);
        }}
      >
        {title}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (busy) return;
          if (locked && !next) setLeaving(true);
          else setOpen(next);
        }}
        title={title}
        description={<span className="sr-only">{m.knowledge_successor_scope()}</span>}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => opener.current ?? false}
        className="sm:max-w-2xl"
      >
        {open && (
          <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
            <div className="space-y-1">
              <p className="font-semibold">
                <bdi>{head.placement.notebookTitle}</bdi> / <bdi>{head.title}</bdi>
              </p>
              <p className="line-clamp-2" dir="auto">
                {documentTextOutsideSpoilers(head.body).join(' ').slice(0, 190)}
              </p>
              <ManualIds value={head} />
            </div>
            <ManualInventory visit={visit} readOutline={readOutline} denied={() => retire('denied')} />
            {owner ? <SendManual {...visit} /> : <ReceiveManual {...visit} />}
            {locked && leaving && (
              <div tabIndex={-1} ref={warning} className="space-y-2">
                <p>{m.knowledge_note_leave_pending()}</p>
                <Button
                  type="button"
                  className={knowledgeControl}
                  disabled={busy}
                  variant="outline"
                  onClick={() => setLeaving(false)}
                >
                  {m.action_cancel()}
                </Button>
                <Button
                  type="button"
                  className={knowledgeControl}
                  disabled={busy}
                  variant="ghost"
                  onClick={() => {
                    visit.pending(false);
                    setOpen(false);
                  }}
                >
                  {m.reaction_discard()}
                </Button>
              </div>
            )}
            {busy && <p role="status">{m.knowledge_restore_preparing()}</p>}
            {error && (
              <p role="alert" ref={alert} tabIndex={-1}>
                {error}
              </p>
            )}
          </div>
        )}
      </ResponsiveDialog>
    </>
  );
}
