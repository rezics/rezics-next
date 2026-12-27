import { ManualIds } from './manual-ids';
import { documentTextOutsideSpoilers } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import type { KnowledgePrivateOperations } from './private-page';
import type { KnowledgePrivateHead } from './private-knowledge';
import { knowledgeControl, KnowledgeDetails } from './workspace';
import { mediaCount } from './manual-file';
import { useManualOperations, type ManualOperations } from './manual-operations';
import { SendManual } from './manual-send';
import { ReceiveManual } from './manual-receive';

type Props = {
  head: KnowledgePrivateHead;
  role: 'owner' | 'editor';
  csrfToken: string;
  read: KnowledgePrivateOperations['read'];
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
  disabled,
  retire,
  pending,
}: Props & { operations: ManualOperations }) {
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [locked, setLocked] = useState(false);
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
      setLocked(value);
      pending(value);
    },
    async checkSource() {
      if (!current()) return false;
      if (!(await operations.role())) {
        if (current()) setError(m.knowledge_successor_stale());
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
          if (!busy && !locked) setOpen(next);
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
            <KnowledgeDetails
              label={m.knowledge_successor_inventory({
                links: head.references?.length ?? 0,
                media: mediaCount(head.body),
              })}
            >
              <p>
                {m.knowledge_licence()} · {head.licence} · {head.language}
              </p>
              <p>
                {m.knowledge_private_subject_ids()} {head.subjectIds.join(', ') || '—'}
              </p>
              <p>
                {m.knowledge_history_source_digest()} <ResourceIdentifier value={head.sha256} full />
              </p>
              <p>{m.knowledge_successor_omitted()}</p>
              {head.publicationId && (
                <p>
                  {m.knowledge_publication_intro()} <ResourceIdentifier value={head.publicationId} />
                </p>
              )}
            </KnowledgeDetails>
            {owner ? <SendManual {...visit} /> : <ReceiveManual {...visit} />}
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
