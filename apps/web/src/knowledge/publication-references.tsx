import { documentTextOutsideSpoilers, type DocumentSnapshot } from '@rezics/document';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { compareIndexedBlocks } from './block-comparison';
import { referenceCopy } from './reference-copy';
import { componentReferenceId, visitReferenceNodes, type KnowledgeReference } from './reference-model';
import { ReferenceIdentity } from './reference-view';
import { knowledgeControl, KnowledgeDetails } from './workspace';

type Projection = { body: DocumentSnapshot; references?: readonly KnowledgeReference[] | undefined };

// The two admitted projections already contain every available target field. Never resolve a target here.
function index({ body, references = [] }: Projection) {
  const labels = new Map<string, string>();
  if (references.length)
    visitReferenceNodes(body.doc, (node) => {
      const id = componentReferenceId(node);
      if (id && typeof node.attrs?.fallback === 'string' && !node.marks?.some((mark) => mark.type === 'spoiler'))
        labels.set(id, node.attrs.fallback);
    });
  return new Map(
    references.map((reference, i) => {
      const label = reference.target && reference.target.kind !== 'fact' ? labels.get(reference.id) : undefined;
      return [reference.id, { position: i + 1, block: { reference, label } }] as const;
    }),
  );
}

// Target projections are closed records of scalar values. Property order has no meaning.
function targetChanged(before: KnowledgeReference['target'], after: KnowledgeReference['target']) {
  if (!before || !after) return false;
  const values = new Map(Object.entries(before));
  return (
    values.size !== Object.keys(after).length || Object.entries(after).some(([key, value]) => values.get(key) !== value)
  );
}

function comparison(live: Projection, candidate: Projection) {
  const { pairs } = compareIndexedBlocks(index(live), index(candidate));
  return pairs.flatMap(({ left, right, reordered, id }) => {
    const before = left?.block.reference;
    const after = right?.block.reference;
    const unknown = before?.target === null || after?.target === null;
    const role = before?.role !== after?.role;
    const attachment = before?.sourceBlockId !== after?.sourceBlockId;
    // Null never establishes that the old and new destinations are the same or different.
    const target = before && after && targetChanged(before.target, after.target);
    const label = !unknown && left?.block.label !== right?.block.label;
    const changed = !before || !after || role || attachment || target || label || reordered;
    return changed || unknown
      ? [{ id, left, right, role, attachment, target, label, unknown, reordered, changed }]
      : [];
  });
}

type Change = ReturnType<typeof comparison>[number];

function Attachment({
  body,
  id,
  other,
  locale,
}: {
  body: DocumentSnapshot;
  id: string;
  other: string | undefined;
  locale: string;
}) {
  const position = body.doc.content?.findIndex((node) => node.attrs?.id === id) ?? -1;
  const node = body.doc.content?.[position];
  const text =
    node && (node.type === 'paragraph' || node.type === 'heading')
      ? documentTextOutsideSpoilers({ ...body, doc: { type: 'doc', content: [node] } })[0]
      : undefined;
  return (
    <>
      {position >= 0 && <>{m.rwkbblocks_position({ position: position + 1 }, { locale: locale as never })} · </>}
      {position < 0 && <>{m.thread_inspection_block({}, { locale: locale as never })} · </>}
      <bdi className="font-mono text-xs">{shortenIdentifier(id, other ? [other] : [])}</bdi>
      {text && (
        <p className="font-normal" dir="auto">
          {text.length > 96 ? text.slice(0, 96).replace(/[\uD800-\uDBFF]$/u, '') + '…' : text}
        </p>
      )}
    </>
  );
}

function Side({
  row,
  other,
  change,
  projection,
  locale,
  title,
}: {
  row: Change['left'];
  other: Change['left'];
  change: Change;
  projection: Projection;
  locale: string;
  title: string;
}) {
  if (!row) return null;
  const options = { locale: locale as never };
  const copy = referenceCopy(locale);
  const { reference, label } = row.block;
  const { role, target, sourceBlockId } = reference;
  const peer = other?.block.reference;
  const kind =
    target &&
    { revision: copy.exact, document: copy.live, subject: copy.subject, fact: copy.fact, conversation: copy.turn }[
      target.kind
    ];
  const names: Record<string, string> = {
    documentId: copy.documentId,
    revisionId: copy.revisionId,
    sha256: copy.digest,
    blockId: copy.passage,
    subjectId: copy.subjectId,
    property: m.candidate_field({}, options),
    statementId: m.catalogue_statement_id({}, options),
    revision: m.value_proposal_revision({}, options),
    release: m.value_proposal_release({}, options),
    conversationId: copy.conversationId,
    messageId: copy.messageId,
  };
  const previous = new Map(Object.entries(peer?.target ?? {}));
  return (
    <div className="min-w-0 space-y-2">
      <p className="text-muted-foreground">
        {title} · [{row.position}]
      </p>
      <p className="text-base font-medium">
        <bdi>{target ? label || kind : m.knowledge_history_reference_unavailable({}, options)}</bdi>
      </p>
      <p>
        <span className={change.role ? 'font-bold' : undefined}>{copy.roles[role]}</span>
        {kind && label && <> · {kind}</>}
        {target?.kind === 'revision' && !target.blockId && <> · {copy.whole}</>}
      </p>
      <div className={change.attachment ? 'font-bold' : undefined}>
        {sourceBlockId ? (
          <Attachment body={projection.body} id={sourceBlockId} other={peer?.sourceBlockId} locale={locale} />
        ) : (
          copy.whole
        )}
      </div>
      {target && (
        <dl className="space-y-1">
          {Object.entries(target).map(([key, value]) => {
            if (key === 'kind') return null;
            const old = previous.get(key);
            const different = !!peer?.target && value !== old;
            if (!different && peer?.target && key !== 'revisionId' && key !== 'blockId' && key !== 'documentId')
              return null;
            const code = String(value);
            return (
              <div key={key} className={'flex flex-wrap items-baseline gap-x-2 ' + (different ? 'font-bold' : '')}>
                <dt>{names[key]}</dt>
                <dd className="font-mono text-xs">
                  <bdi>{shortenIdentifier(code, old === undefined ? [] : [String(old)])}</bdi>
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      <KnowledgeDetails label={copy.details}>
        <ReferenceIdentity reference={reference} locale={locale} />
      </KnowledgeDetails>
    </div>
  );
}

export function PublicationReferences({
  live,
  candidate,
  locale,
  onReturn,
}: {
  live: Projection;
  candidate: Projection;
  locale: string;
  onReturn: (id: string) => void;
}) {
  const options = { locale: locale as never };
  const heading = useId();
  const start = useRef<HTMLHeadingElement>(null);
  const changes = useMemo(() => comparison(live, candidate), [live, candidate]);
  const [page, setPage] = useState(1);
  const moved = useRef(false);
  useLayoutEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    start.current?.focus({ preventScroll: true });
    start.current?.scrollIntoView({ block: 'start' });
  }, [page]);
  if (!live.references?.length && !candidate.references?.length) return null;
  const change = changes[page - 1];
  const unknown = changes.filter((row) => row.unknown).length;
  const count = changes.filter((row) => row.changed).length;
  const unavailable = m.settings_watches_target_unavailable({}, options);
  const copy = referenceCopy(locale);
  return (
    <section aria-labelledby={heading} className="min-w-0 space-y-3 border-t border-border pt-4 text-sm">
      <h4
        ref={start}
        tabIndex={-1}
        id={heading}
        className="scroll-mt-20 text-base font-semibold focus-visible:outline-2 focus-visible:outline-ring"
      >
        {copy.title}
        {count > 0 && (
          <>
            {' '}
            · {m.changes_title({}, options)} ({count})
          </>
        )}
        {unknown > 0 && (
          <>
            {' '}
            · {unavailable} ({unknown})
          </>
        )}
      </h4>
      {!change && <p>{m.rw_authoring_no_changes({}, options)}</p>}
      {change && (
        <>
          <CataloguePageNavigation
            page={page}
            pages={changes.length}
            onPageChange={(next) => {
              if (next === page) return;
              moved.current = true;
              setPage(next);
            }}
            labels={{
              navigation: copy.title,
              previous: m.knowledge_backlinks_before({}, options),
              next: m.knowledge_backlinks_after({}, options),
              page: (n) => m.library_window_number({ page: n }, options),
            }}
          />
          <div key={change.id} className="min-w-0 space-y-3">
            <p role="status" className="font-medium">
              {!change.left
                ? m.package_project_added({}, options)
                : !change.right
                  ? m.package_project_removed({}, options)
                  : [
                      change.changed && m.package_project_changed({}, options),
                      change.target && m.presentation_preview_target({}, options),
                      change.role && copy.role,
                      change.attachment && m.thread_inspection_block({}, options),
                      change.label && m.zone_words_text({}, options),
                      change.reordered && m.rwkbblocks_order({}, options),
                      change.unknown && unavailable,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              {' · '}
              {m.rwkbfix_occurrence({}, options)} <bdi className="font-mono text-xs">{change.id}</bdi>
            </p>
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <Side
                row={change.left}
                other={change.right}
                projection={live}
                change={change}
                locale={locale}
                title={m.knowledge_live_kind({}, options)}
              />
              <Side
                row={change.right}
                other={change.left}
                projection={candidate}
                change={change}
                locale={locale}
                title={m.knowledge_publication_review({}, options)}
              />
            </div>
            {change.right && (
              <Button type="button" variant="outline" className={knowledgeControl} onClick={() => onReturn(change.id)}>
                {m.authored_back_to_preview({}, options)} · [{change.right.position}]
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
