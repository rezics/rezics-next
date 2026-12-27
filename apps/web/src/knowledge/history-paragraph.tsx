import {
  parseDocument,
  serializeDocument,
  schemaForProfile,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { KnowledgeHistoryRevision, KnowledgeHistoryRow } from './history';
import type { KnowledgeReference } from './reference-model';
import { knowledgeControl } from './workspace';

export type ParagraphRecovery = {
  digest: string;
  references: readonly KnowledgeReference[];
  apply: (body: DocumentSnapshot, id: string, current: () => boolean, finish: () => void) => Promise<boolean>;
};

export function saver(row: KnowledgeHistoryRow, locale: string) {
  const options = { locale: locale as never };
  if (row.savedBy === 'owner') return m.revisiondesk_owner({}, options);
  if (row.savedBy === 'collaborator') return m.revisiondesk_collaborator({}, options);
  return m.revisiondesk_unknown({}, options);
}

// Extension payloads, footnote links and managed references depend on more than this paragraph.
function standalone(node: DocumentNode) {
  return (
    node.type === 'paragraph' && (node.content ?? []).every((part) => part.type === 'text' || part.type === 'hardBreak')
  );
}

type Entry = { block: DocumentNode; position: number };

export function HistoryParagraph({
  earlier,
  base,
  local,
  source,
  current,
  draft,
  recovery,
  locale,
  onDone,
}: {
  earlier: Entry;
  base: Entry;
  local: Entry | undefined;
  source: KnowledgeHistoryRevision;
  current: KnowledgeHistoryRevision;
  draft: DocumentSnapshot;
  recovery: ParagraphRecovery;
  locale: string;
  onDone: () => void;
}) {
  const options = { locale: locale as never };
  const id = base.block.attrs!.id as string;
  const [review, setReview] = useState(false);
  const [state, setState] = useState<'idle' | 'checking' | 'invalid' | 'failed'>('idle');
  const ticket = useRef(0);
  const trigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    setReview(false);
    setState('idle');
    return () => {
      ticket.current++;
    };
  }, [draft, source, current, recovery.references]);

  if (base.block.type !== 'paragraph' || earlier.block.type !== 'paragraph') return null;
  // Wire keys are canonicalized. Editor snapshots can express the same node in a different key order.
  const schema = schemaForProfile(draft.profile);
  if (
    !local ||
    local.block.type !== 'paragraph' ||
    draft.profile !== current.body.profile ||
    !schema.nodeFromJSON(local.block).eq(schema.nodeFromJSON(base.block))
  )
    return <p className="text-sm text-muted-foreground">{m.revisiondesk_local({}, options)}</p>;
  if (
    !standalone(earlier.block) ||
    !standalone(base.block) ||
    [source.references, current.references, recovery.references].some((refs) =>
      refs.some((ref) => ref.sourceBlockId === id),
    )
  )
    return <p className="text-sm text-muted-foreground">{m.revisiondesk_linked({}, options)}</p>;

  async function apply() {
    if (!local || state === 'checking') return;
    const request = ++ticket.current;
    const active = () => ticket.current === request;
    let next: DocumentSnapshot;
    try {
      const content = [...draft.doc.content!];
      content[local.position - 1] = earlier.block;
      next = parseDocument({ ...draft, doc: { ...draft.doc, content } });
      if (new TextEncoder().encode(serializeDocument(next)).byteLength > 2 * 1024 * 1024) {
        setState('invalid');
        return;
      }
    } catch {
      setState('invalid');
      return;
    }
    setState('checking');
    const applied = await recovery.apply(next, id, active, onDone);
    if (!applied && active()) setState('failed');
  }

  const peers = [source.revisionId, current.revisionId];
  return (
    <div className="space-y-2">
      <Button
        type="button"
        ref={trigger}
        variant="outline"
        className={knowledgeControl}
        aria-expanded={review}
        onClick={() => {
          ticket.current++;
          setState('idle');
          setReview(!review);
        }}
      >
        {m.revisiondesk_review({ position: local.position }, options)}
      </Button>
      {review && (
        <div className="space-y-3 border-s-2 border-primary ps-3 text-sm">
          <p>
            {m.revisiondesk_scope(
              {
                target: local.position,
                source: earlier.position,
                from: shortenIdentifier(source.revisionId, peers),
                to: shortenIdentifier(current.revisionId, peers),
              },
              options,
            )}
          </p>
          {state === 'invalid' && <p role="alert">{m.revisiondesk_invalid({}, options)}</p>}
          {state === 'failed' && <p role="alert">{m.knowledge_history_compare_unavailable({}, options)}</p>}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className={knowledgeControl}
              disabled={state === 'checking' || state === 'invalid'}
              onClick={() => void apply()}
            >
              {state === 'checking' ? m.knowledge_private_preparing({}, options) : m.revisiondesk_apply({}, options)}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={knowledgeControl}
              onClick={() => {
                ticket.current++;
                setReview(false);
                trigger.current?.focus();
              }}
            >
              {m.knowledge_lifecycle_cancel({}, options)}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
