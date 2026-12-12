import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { knowledgeAuthoringImageSelection } from './media';
import { useKnowledgeImageRenderer } from './media-view';
import { KnowledgeDetails, knowledgeControl } from './workspace';
import { useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import type { DocumentSnapshot } from '@rezics/document';
import { DocumentBody } from '../document-body';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { m } from '../paraglide/messages.js';
import type { KnowledgeHistoryComparison, KnowledgeHistoryRevision } from './history';

type DocumentBlock = NonNullable<DocumentSnapshot['doc']['content']>[number];
type BlockChange = 'same' | 'only' | 'changed' | 'reordered';

function indexBlocks(body: DocumentSnapshot) {
  return new Map(
    body.doc.content!.map((block, index) => [block.attrs!.id as string, { block, position: index + 1 }] as const),
  );
}

function compareBlocks(leftBody: DocumentSnapshot, rightBody: DocumentSnapshot) {
  const leftById = indexBlocks(leftBody);
  const rightById = indexBlocks(rightBody);
  const ids = [...leftById.keys(), ...[...rightById.keys()].filter((id) => !leftById.has(id))];
  const pairs = ids.map((id) => {
    const left = leftById.get(id);
    const right = rightById.get(id);
    const change: BlockChange =
      !left || !right
        ? 'only'
        : JSON.stringify(left.block) === JSON.stringify(right.block)
          ? 'same'
          : 'changed';
    return { id, left, right, change, reordered: false, difference: 0 };
  });

  // Only a reversed pair of shared IDs proves an order change. Insertions alone shift positions.
  // In left order, mark both ends of each inversion with a suffix minimum and a prefix maximum.
  let earliest = Infinity;
  for (let i = pairs.length - 1; i >= 0; i--) {
    const pair = pairs[i]!;
    if (!pair.left || !pair.right) continue;
    pair.reordered = pair.right.position > earliest;
    earliest = Math.min(earliest, pair.right.position);
  }
  let latest = 0;
  let total = 0;
  for (const pair of pairs) {
    if (pair.left && pair.right) {
      pair.reordered ||= pair.right.position < latest;
      latest = Math.max(latest, pair.right.position);
    }
    if (pair.change !== 'same' || pair.reordered) pair.difference = ++total;
  }
  return { pairs, total };
}

/** Synchronous, visit-local navigation. No private anchor enters the URL or browser history. */
function jump(event: MouseEvent<HTMLButtonElement>, id: string, reveal?: (target: HTMLElement) => void) {
  const source = event.currentTarget;
  const document = source.ownerDocument;
  const target = document.getElementById(id);
  if (
    !source.isConnected ||
    !target ||
    !source.closest('[data-history-comparison]')?.contains(target) ||
    target.closest('[hidden], [inert], [aria-hidden="true"]')
  )
    return;
  if (event.detail === 0 && document.activeElement === source) target.focus({ preventScroll: true });
  if (reveal) reveal(target);
  else target.scrollIntoView?.({ block: 'center', inline: 'nearest' });
}

function Value({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-sm font-medium">{label}</dt>
      <dd className="min-w-0 whitespace-pre-wrap break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">
        {children}
      </dd>
    </div>
  );
}

function RevisionMetadata({
  revision,
  side,
  locale,
  onRestore,
}: {
  revision: KnowledgeHistoryRevision;
  side: 'left' | 'right';
  locale: string;
  onRestore?: ((revision: KnowledgeHistoryRevision, event: MouseEvent<HTMLButtonElement>) => void) | undefined;
}) {
  const options = { locale: locale as never };
  return (
    <section
      className="min-w-0 space-y-4"
      aria-label={side === 'left' ? m.knowledge_history_left({}, options) : m.knowledge_history_right({}, options)}
    >
      <h3 className="break-words text-lg font-semibold leading-snug [overflow-wrap:anywhere]">
        {side === 'left' ? m.knowledge_history_left({}, options) : m.knowledge_history_right({}, options)}
        {' · '}
        <bdi lang={revision.language ?? undefined}>{revision.title}</bdi>
      </h3>
      {onRestore ? (
        <Button
          type="button"
          variant="outline"
          className={knowledgeControl}
          onClick={(event) => onRestore(revision, event)}
        >
          {m.studio_revision_copy({}, options)}
        </Button>
      ) : null}
      <KnowledgeDetails label={m.knowledge_workspace_details({}, options)}>
        <dl className="min-w-0 space-y-3">
          <Value label={m.knowledge_private_revision({}, options)}>{revision.revisionId}</Value>
          <Value label={m.knowledge_private_document_title({}, options)}>{revision.title}</Value>
          <Value label={m.knowledge_private_language({}, options)}>{revision.language ?? '—'}</Value>
          <Value label={m.knowledge_private_licence({}, options)}>{revision.licence}</Value>
          <Value label={m.knowledge_history_digest({}, options)}>{revision.sha256}</Value>
          <Value label={m.knowledge_private_subject_ids({}, options)}>{revision.subjectIds.join('\n')}</Value>
          <Value label={m.knowledge_history_provenance({}, options)}>
            {revision.provenance ? JSON.stringify(revision.provenance, null, 2) : '—'}
          </Value>
        </dl>
      </KnowledgeDetails>
      <details className="min-w-0 space-y-3 border-t border-border pt-3">
        <NativeDisclosureSummary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          {m.knowledge_history_references({}, options)}
        </NativeDisclosureSummary>
        {revision.references.length ? (
          <dl className="min-w-0 space-y-3">
            {revision.references.map((reference) => (
              <Value key={reference.id} label={`${reference.id} · ${reference.role}`}>
                {reference.sourceBlockId ? `${reference.sourceBlockId}\n` : ''}
                {reference.target === null
                  ? m.knowledge_history_reference_unavailable({}, options)
                  : JSON.stringify(reference.target, null, 2)}
              </Value>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">{m.knowledge_history_no_references({}, options)}</p>
        )}
      </details>
      <details className="min-w-0 space-y-3 border-t border-border pt-3">
        <NativeDisclosureSummary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          {m.knowledge_history_source({}, options)}
        </NativeDisclosureSummary>
        <pre className="min-w-0 whitespace-pre-wrap break-words text-sm [overflow-wrap:anywhere]">
          {revision.source}
        </pre>
      </details>
    </section>
  );
}

function RevisionBlock({
  revision,
  entry,
  side,
  difference,
  locale,
  renderImage,
}: {
  renderImage: ReturnType<typeof useKnowledgeImageRenderer>;
  revision: KnowledgeHistoryRevision;
  entry: { block: DocumentBlock; position: number };
  side: 'left' | 'right';
  difference: BlockChange;
  locale: string;
}) {
  const options = { locale: locale as never };
  const { block, position } = entry;
  const id = block.attrs!.id as string;
  return (
    <section className="min-w-0 space-y-2" data-revision-difference={difference}>
      <h4 className="text-sm font-medium text-muted-foreground">
        {side === 'left' ? m.knowledge_history_left({}, options) : m.knowledge_history_right({}, options)}
        {' · '}
        {m.rwkbblocks_position({ position }, options)}
        {difference === 'same' ? ` · ${m.knowledge_history_unchanged({}, options)}` : null}
      </h4>
      <DocumentBody
        document={{ ...revision.body, doc: { type: 'doc', content: [block] } }}
        locale={locale}
        renderImage={renderImage}
        visitKey={`${revision.documentId}:${revision.revisionId}:${id}`}
      />
    </section>
  );
}

/** Exact saved snapshots are read-only. The local draft has no revision identity. */
export function KnowledgeHistoryComparisonView({
  comparison,
  draft,
  locale,
  onRestore,
  workingRevisionId,
}: {
  comparison: KnowledgeHistoryComparison;
  draft: DocumentSnapshot | null;
  locale: string;
  onRestore?: ((revision: KnowledgeHistoryRevision, event: MouseEvent<HTMLButtonElement>) => void) | undefined;
  workingRevisionId?: string;
}) {
  const options = { locale: locale as never };
  const viewId = useId();
  const [view, setView] = useState<'both' | 'left' | 'right'>('both');
  const revealTarget = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    // Showing the second side can change the height of every preceding row on a phone.
    const target = revealTarget.current;
    revealTarget.current = null;
    if (view === 'both' && target?.isConnected) target.scrollIntoView?.({ block: 'center', inline: 'nearest' });
  }, [view]);
  const leftImage = useKnowledgeImageRenderer(
    comparison.left.body,
    knowledgeAuthoringImageSelection(comparison.left),
    locale,
  );
  const rightImage = useKnowledgeImageRenderer(
    comparison.right.body,
    knowledgeAuthoringImageSelection(comparison.right),
    locale,
  );
  const { pairs, total } = useMemo(
    () => compareBlocks(comparison.left.body, comparison.right.body),
    [comparison.left.body, comparison.right.body],
  );
  const controlsId = `${viewId}-controls`;
  const differenceId = (index: number) => `${viewId}-difference-${index}`;
  return (
    <div className="min-w-0 space-y-5 [overflow-wrap:anywhere]" data-history-comparison>
      <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
        {m.knowledge_history_difference_help({}, options)}
      </p>
      <div className="grid min-w-0 gap-8 lg:grid-cols-2">
        <RevisionMetadata
          revision={comparison.left}
          side="left"
          locale={locale}
          onRestore={comparison.left.revisionId === workingRevisionId ? undefined : onRestore}
        />
        <RevisionMetadata
          revision={comparison.right}
          side="right"
          locale={locale}
          onRestore={comparison.right.revisionId === workingRevisionId ? undefined : onRestore}
        />
      </div>
      <FieldSet className="top-0 z-10 min-w-0 border-y border-border bg-background/95 py-1 [@media(min-height:36rem)]:sticky">
        <FieldLegend variant="label" className="sr-only">
          {m.knowledge_history_comparison({}, options)}
        </FieldLegend>
        <RadioGroup
          aria-label={m.knowledge_history_comparison({}, options)}
          value={view}
          onValueChange={(value) => {
            if (value === 'both' || value === 'left' || value === 'right') setView(value);
          }}
          className="grid min-w-0 grid-cols-3 gap-2"
        >
          {(['both', 'left', 'right'] as const).map((choice) => {
            const inputId = `${viewId}-${choice}`;
            const label =
              choice === 'both'
                ? m.rwkbblocks_both({}, options)
                : choice === 'left'
                  ? m.knowledge_history_left({}, options)
                  : m.knowledge_history_right({}, options);
            return (
              <Field key={choice} orientation="horizontal" className="min-w-0 items-center gap-2">
                <RadioGroupItem id={inputId} value={choice} />
                <FieldLabel htmlFor={inputId} className="min-h-11 min-w-0 break-words leading-snug">
                  {label}
                </FieldLabel>
              </Field>
            );
          })}
        </RadioGroup>
      </FieldSet>
      {total ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <Button
            id={controlsId}
            type="button"
            variant="outline"
            className={knowledgeControl}
            onClick={(event) => jump(event, differenceId(1))}
          >
            {m.rwkbblocks_first({}, options)}
          </Button>
          <p className="min-w-0 flex-[1_1_18rem] text-sm text-muted-foreground">{m.rwkbblocks_scope({}, options)}</p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{m.rwkbblocks_match({}, options)}</p>
      )}
      <ol className="min-w-0 divide-y divide-border">
        {pairs.map((pair) => {
          const hiddenOnlySide = (view === 'left' && !pair.left) || (view === 'right' && !pair.right);
          const difference = pair.reordered && pair.change === 'same' ? 'reordered' : pair.change;
          const labelId = differenceId(pair.difference);
          return (
            <li key={pair.id} data-revision-block-id={pair.id} className="min-w-0 space-y-3 py-4">
              {pair.difference ? (
                <div
                  role="group"
                  aria-labelledby={labelId}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1"
                >
                  <h4
                    id={labelId}
                    tabIndex={-1}
                    className="min-w-0 border-s-2 border-primary ps-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                  >
                    {m.rwkbblocks_difference({ current: pair.difference, total }, options)}
                    {' · '}
                    {pair.change === 'only'
                      ? pair.left
                        ? m.rwkbblocks_left_only({}, options)
                        : m.rwkbblocks_right_only({}, options)
                      : pair.change === 'changed'
                        ? m.knowledge_history_changed({}, options)
                        : null}
                    {pair.reordered && pair.change === 'changed' ? ' · ' : null}
                    {pair.reordered ? m.rwkbblocks_order({}, options) : null}
                  </h4>
                  <div className="flex min-w-0 flex-wrap items-center gap-x-4">
                    {hiddenOnlySide && (
                      <Button
                        type="button"
                        variant="outline"
                        className={knowledgeControl}
                        onClick={(event) =>
                          jump(event, labelId, (target) => {
                            revealTarget.current = target;
                            setView('both');
                          })
                        }
                      >
                        {m.rwkbblocks_both({}, options)}
                      </Button>
                    )}
                    {pair.difference < total && (
                      <Button
                        type="button"
                        variant="link"
                        className={`${knowledgeControl} px-0`}
                        onClick={(event) => jump(event, differenceId(pair.difference + 1))}
                      >
                        {m.rwkbblocks_next({}, options)}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="link"
                      className={`${knowledgeControl} px-0 text-muted-foreground`}
                      onClick={(event) => jump(event, controlsId)}
                    >
                      {m.rwkbblocks_controls({}, options)}
                    </Button>
                  </div>
                </div>
              ) : null}
              <div className={view === 'both' ? 'grid min-w-0 gap-5 lg:grid-cols-2' : 'min-w-0'}>
                {pair.left && view !== 'right' ? (
                  <RevisionBlock
                    revision={comparison.left}
                    entry={pair.left}
                    side="left"
                    renderImage={leftImage}
                    difference={difference}
                    locale={locale}
                  />
                ) : null}
                {pair.right && view !== 'left' ? (
                  <div className={view === 'both' ? 'min-w-0 lg:col-start-2' : 'min-w-0'}>
                    <RevisionBlock
                      revision={comparison.right}
                      entry={pair.right}
                      side="right"
                      renderImage={rightImage}
                      difference={difference}
                      locale={locale}
                    />
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      {draft ? (
        <section
          className="min-w-0 space-y-4 border-t border-border pt-6"
          aria-label={m.knowledge_private_your_draft({}, options)}
        >
          <h3 className="text-lg font-semibold">{m.knowledge_private_your_draft({}, options)}</h3>
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {m.knowledge_history_local_draft({}, options)}
          </p>
          <DocumentBody document={draft} locale={locale} renderImage={rightImage} />
        </section>
      ) : null}
    </div>
  );
}
