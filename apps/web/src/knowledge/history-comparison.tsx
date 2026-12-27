import { ResourceDetails } from '../resource-details';
import { HistoryParagraph, saver, type ParagraphRecovery } from './history-paragraph';
import { compareIndexedBlocks } from './block-comparison';
import { PrivateSourceComparison } from './public-comparison';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { knowledgeAuthoringImageSelection } from './media';
import { useKnowledgeImageRenderer } from './media-view';
import { knowledgeControl, KnowledgeIdentity, KnowledgeValue, KnowledgeSubjectIds } from './workspace';
import { ReferenceIdentity, KnowledgeReuseProvenance } from './reference-view';
import { referenceLabel } from './reference-model';
import { useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import type { DocumentSnapshot } from '@rezics/document';
import { DocumentBody } from '../document-body';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { m } from '../paraglide/messages.js';
import type { KnowledgeHistoryComparison, KnowledgeHistoryRevision, KnowledgeHistoryRow } from './history';

type DocumentBlock = NonNullable<DocumentSnapshot['doc']['content']>[number];
type BlockChange = 'same' | 'only' | 'changed' | 'reordered';

function indexBlocks(body: DocumentSnapshot) {
  return new Map(
    body.doc.content!.map((block, index) => [block.attrs!.id as string, { block, position: index + 1 }] as const),
  );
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
      <ResourceDetails label={m.knowledge_workspace_details({}, options)}>
        <dl className="min-w-0 space-y-3">
          <KnowledgeIdentity
            label={m.knowledge_private_revision({}, options)}
            value={revision.revisionId}
            locale={locale}
          />
          <KnowledgeValue label={m.knowledge_private_language({}, options)} value={revision.language ?? '—'} />
          <KnowledgeValue label={m.knowledge_private_licence({}, options)} value={revision.licence} />
          <KnowledgeIdentity label={m.knowledge_history_digest({}, options)} value={revision.sha256} locale={locale} />
          <KnowledgeSubjectIds
            label={m.knowledge_private_subject_ids({}, options)}
            ids={revision.subjectIds}
            locale={locale}
          />
        </dl>
        {revision.provenance?.representation === 'authoring' && (
          <section className="min-w-0 space-y-3">
            <h4 className="font-medium">{m.knowledge_history_provenance({}, options)}</h4>
            <dl className="min-w-0 space-y-2">
              <KnowledgeIdentity
                locale={locale}
                label={m.knowledge_private_document_id({}, options)}
                value={revision.provenance.documentId}
              />
              <KnowledgeIdentity
                locale={locale}
                label={m.knowledge_private_revision({}, options)}
                value={revision.provenance.revisionId}
              />
              <KnowledgeIdentity
                locale={locale}
                label={m.knowledge_history_digest({}, options)}
                value={revision.provenance.sha256}
              />
            </dl>
          </section>
        )}
        {revision.provenance?.representation === 'public' && (
          <KnowledgeReuseProvenance provenance={revision.provenance} locale={locale} openInNewTab />
        )}
        {revision.provenance?.representation === 'public' && (
          <PrivateSourceComparison source={revision.provenance} locale={locale} />
        )}
      </ResourceDetails>
      <details className="min-w-0 space-y-3 border-t border-border pt-3">
        <NativeDisclosureSummary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          {m.knowledge_history_references({}, options)}
        </NativeDisclosureSummary>
        {revision.references.length ? (
          <ol className="min-w-0 divide-y">
            {revision.references.map((reference) => (
              <li key={reference.id} className="space-y-2 py-3">
                <h4 className="font-medium">
                  {referenceLabel(revision.body, reference.id) ||
                    m.knowledge_history_reference_unavailable({}, options)}
                </h4>
                <ReferenceIdentity reference={reference} locale={locale} />
                <dl>
                  <KnowledgeIdentity
                    locale={locale}
                    label={m.rwkbfix_occurrence({}, options)}
                    value={reference.id}
                    peers={revision.references.map((item) => item.id)}
                  />
                </dl>
              </li>
            ))}
          </ol>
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
  label,
  locale,
  renderImage,
}: {
  renderImage: ReturnType<typeof useKnowledgeImageRenderer>['renderImage'];
  revision: KnowledgeHistoryRevision;
  entry: { block: DocumentBlock; position: number };
  side: 'left' | 'right';
  difference: BlockChange;
  label?: string | undefined;
  locale: string;
}) {
  const options = { locale: locale as never };
  const { block, position } = entry;
  const id = block.attrs!.id as string;
  return (
    <section className="min-w-0 space-y-2" data-revision-difference={difference}>
      <h4 className="text-sm font-medium text-muted-foreground">
        {label ?? (side === 'left' ? m.knowledge_history_left({}, options) : m.knowledge_history_right({}, options))}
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
  selected = [],
  recovery,
  onRecovered,
}: {
  comparison: KnowledgeHistoryComparison;
  draft: DocumentSnapshot | null;
  locale: string;
  onRestore?: ((revision: KnowledgeHistoryRevision, event: MouseEvent<HTMLButtonElement>) => void) | undefined;
  workingRevisionId?: string;
  selected?: readonly KnowledgeHistoryRow[];
  recovery?: ParagraphRecovery | undefined;
  onRecovered?: () => void;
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
    () => compareIndexedBlocks(indexBlocks(comparison.left.body), indexBlocks(comparison.right.body)),
    [comparison.left.body, comparison.right.body],
  );
  const references = recovery?.references;
  const local = useMemo(() => (draft && references ? indexBlocks(draft) : null), [draft, references]);
  const linked = useMemo(
    () =>
      new Set(
        [...comparison.left.references, ...comparison.right.references, ...(references ?? [])].map(
          (ref) => ref.sourceBlockId,
        ),
      ),
    [comparison, references],
  );
  const { left, right } = comparison;
  const current = left.revisionId === workingRevisionId ? left : right.revisionId === workingRevisionId ? right : null;
  const source = current === left ? right : left;
  function blockLabel(revision: KnowledgeHistoryRevision, difference: BlockChange) {
    if (!current || !selected.length) return;
    const row = selected.find((item) => item.revisionId === revision.revisionId);
    const version = revision === current ? m.revisiondesk_current({}, options) : m.revisiondesk_selected({}, options);
    return row && difference !== 'same' ? version + ' · ' + saver(row, locale) : version;
  }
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
                    label={blockLabel(left, difference)}
                    side="left"
                    renderImage={leftImage.renderImage}
                    difference={difference}
                    locale={locale}
                  />
                ) : null}
                {pair.right && view !== 'left' ? (
                  <div className={view === 'both' ? 'min-w-0 lg:col-start-2' : 'min-w-0'}>
                    <RevisionBlock
                      revision={comparison.right}
                      entry={pair.right}
                      label={blockLabel(right, difference)}
                      side="right"
                      renderImage={rightImage.renderImage}
                      difference={difference}
                      locale={locale}
                    />
                  </div>
                ) : null}
              </div>
              {view === 'both' &&
                pair.change === 'changed' &&
                pair.left &&
                pair.right &&
                current &&
                draft &&
                recovery &&
                current.sha256 === recovery.digest &&
                onRecovered && (
                  <HistoryParagraph
                    earlier={current === left ? pair.right : pair.left}
                    base={current === left ? pair.left : pair.right}
                    source={source}
                    current={current}
                    local={local?.get(pair.id)}
                    linked={linked.has(pair.id)}
                    draft={draft}
                    recovery={recovery}
                    onDone={onRecovered}
                    locale={locale}
                  />
                )}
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
          <DocumentBody document={draft} locale={locale} renderImage={rightImage.renderImage} />
        </section>
      ) : null}
      {leftImage.sources || rightImage.sources ? (
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          {leftImage.sources && (
            <div aria-label={m.knowledge_history_left({}, options)} role="group">
              {leftImage.sources}
            </div>
          )}
          {rightImage.sources && (
            <div className="lg:col-start-2" aria-label={m.knowledge_history_right({}, options)} role="group">
              {rightImage.sources}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
