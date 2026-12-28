import { useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ChoiceField } from '@rezics/ui/choice-field';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import { passageLabel } from '../../passage-label';
import { PassagePreview } from '../passage-preview';
import { KnowledgeDetails, knowledgeControl, knowledgeLink } from '../workspace';
import { KnowledgeReferenceList } from '../reference-view';
import { knowledgeExactHref, type KnowledgePublicDocument } from '../public-read';
import { SelectedConnections } from './citation-context';
import { VersionTrail, type VersionProps } from './versions';
import { researchTextLimits, type Finding } from './draft';
import { replacementLabels } from './replacement-labels';
import { workingLabels } from './working-labels';
import { getLocale } from '../../paraglide/runtime.js';
import { exactSource, passages, sourceHref, type Source } from './evidence';

export function findingLabels(): Record<Finding, string> {
  return { supports: m.research_supports(), challenges: m.research_challenges(), unclear: m.research_unclear() };
}

function CitedSources({
  document,
  locale,
  add,
}: {
  document: KnowledgePublicDocument;
  locale: string;
  add: (link: string) => void;
}) {
  const [opened, setOpened] = useState(false);
  const references = document.references;
  const numbers = useMemo(() => new Map(references?.map((row, index) => [row.id, index + 1] as const)), [references]);
  if (!references?.some(({ target }) => !target || target.kind === 'revision')) return null;
  return (
    <KnowledgeDetails label={m.research_follow()} onReveal={() => setOpened(true)}>
      {opened && (
        <KnowledgeReferenceList
          body={document.body}
          references={references}
          locale={locale}
          embedded
          openInNewTab
          inspectable={false}
          actions={(item) => {
            const target = item.target;
            if (target?.kind !== 'revision') return null;
            const href = knowledgeExactHref(locale, target.documentId, target.revisionId, target);
            return (
              <Button type="button" variant="outline" className={knowledgeControl} onClick={() => add(href)}>
                {m.research_add()} [{numbers.get(item.id)}]
                <span className="sr-only">
                  {' '}
                  {target.blockId ? m.knowledge_public_compare_passage() : m.knowledge_reference_whole()}
                </span>
              </Button>
            );
          }}
        />
      )}
    </KnowledgeDetails>
  );
}

// Keep a long document searchable without mounting a menu for every paragraph.
// Browsing another range never changes which passage is being cited.
export function SourcePassage({
  choices,
  blockId,
  onSelect,
  adding = false,
}: {
  choices: ReturnType<typeof passages>;
  adding?: boolean;
  blockId: string | undefined;
  onSelect: (value: string) => void;
}) {
  const size = 40;
  const [filter, setFilter] = useState('');
  const [start, setStart] = useState(
    () =>
      Math.floor(
        Math.max(
          choices.findIndex((p) => p.id === blockId),
          0,
        ) / size,
      ) * size,
  );
  const matches = useMemo(() => {
    const term = filter.trim().toLocaleLowerCase();
    return term ? choices.filter((choice) => choice.text.toLocaleLowerCase().includes(term)) : choices;
  }, [choices, filter]);
  // Another row can take the last remaining passage on this page.
  const offset = start < matches.length ? start : 0;
  const page = matches.slice(offset, offset + size);
  const current = choices.find((item) => item.id === blockId);
  if (current && !page.includes(current)) page.unshift(current);
  return (
    <div className="min-w-0 space-y-2">
      {(choices.length > size || filter) && (
        <Input
          type="search"
          maxLength={128}
          placeholder={m.editor_workbench_search_for()}
          aria-label={m.editor_workbench_search_for()}
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setStart(0);
          }}
        />
      )}
      {matches.length > size && (
        <ChoiceField
          aria-label={m.arc_reader_pages()}
          value={String(offset)}
          items={Array.from({ length: Math.ceil(matches.length / size) }, (_, index) => ({
            value: String(index * size),
            label: index * size + 1 + '–' + Math.min(matches.length, (index + 1) * size) + ' / ' + matches.length,
          }))}
          onValueChange={(value) => setStart(Number(value))}
        />
      )}
      <ChoiceField
        wrap
        {...(adding ? { 'aria-label': m.research_list_add() } : { label: m.knowledge_block_citation_choose() })}
        value={blockId ?? ''}
        onValueChange={onSelect}
        items={[
          { value: '', label: adding ? m.knowledge_block_citation_choose() : m.knowledge_reference_whole() },
          ...page.map(({ id, text, ordinal }) => ({
            value: id,
            label: (
              <bdi>
                {ordinal}. {passageLabel(text)}
              </bdi>
            ),
          })),
        ]}
      />
      {!matches.length && (
        <p role="status" className="text-sm">
          {m.editor_workbench_no_matches()}
        </p>
      )}
    </div>
  );
}

type Props = VersionProps & {
  failedSwitch: boolean;
  writable: boolean;
  onRemove: () => void;
  onRetry: () => void;
  onSelect: (id: string) => void;
  onAssess: (finding: Finding) => void;
  onComment: (text: string) => void;
};

export function ResearchSource({
  failedSwitch,
  writable,
  onRemove,
  onRetry,
  onSelect,
  onAssess,
  onComment,
  ...trail
}: Props) {
  const { sources, number, revisionPeers, version, onAdd } = trail;
  const source = sources[number - 1]!;
  const review = version !== undefined;
  const { document, request, finding, comment } = source;
  const blockId = request.citation?.blockId;
  const choices = useMemo(() => (document ? passages(document) : []), [document]);
  const [adding, setAdding] = useState(false);
  const used = sources.flatMap(({ request: other }) =>
    other.documentId === request.documentId && other.revisionId === request.revisionId && other.citation?.blockId
      ? [other.citation.blockId]
      : [],
  );
  const available = (choice: { id: string }) => !used.includes(choice.id);
  const selected = blockId ? choices.find((p) => p.id === blockId) : undefined;
  const preview =
    selected?.text ??
    (!blockId
      ? choices
          .slice(0, 3)
          .map((p) => p.text)
          .join(' … ')
      : '');
  const labels = findingLabels();
  const copy = workingLabels[getLocale()];
  const previous = source.previousFinding ?? (source.failure ? finding : undefined);
  return (
    <article
      tabIndex={-1}
      data-source={number}
      className="min-w-0 space-y-3 self-start border-t border-border pt-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-ring"
    >
      <header className="flex items-start gap-3">
        <span className="mt-1 shrink-0 text-sm tabular-nums text-muted-foreground">[{number}]</span>
        <div className="min-w-0 grow space-y-1">
          <h3 className="text-lg font-semibold leading-snug">
            {document ? (
              <a href={sourceHref(request)} rel="noreferrer" target="_blank" className={knowledgeLink + ' gap-1'}>
                <bdi>{document.title}</bdi>
                <span className="sr-only">
                  {blockId ? m.knowledge_block_citation_link() : m.knowledge_reference_exact()}
                </span>
                <ExternalLink aria-hidden className="size-4 shrink-0" />
              </a>
            ) : source.failure ? (
              m.knowledge_history_reference_unavailable()
            ) : (
              m.knowledge_reference_loading()
            )}
          </h3>
          {document && (
            <p className="text-sm text-muted-foreground">
              <time dateTime={document.publishedAt}>
                {new Intl.DateTimeFormat(request.locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
                  new Date(document.publishedAt),
                )}
              </time>
              {' · '}
              <bdi dir="ltr" className="font-mono text-xs">
                {shortenIdentifier(document.revisionId, revisionPeers)}
              </bdi>
              {' · '}
              <bdi>{document.licence}</bdi>
            </p>
          )}
        </div>
      </header>
      {failedSwitch && (
        <p role="alert" className="text-sm font-medium">
          {replacementLabels[getLocale()].failed}
        </p>
      )}
      {source.failure && (
        <div className="space-y-2">
          <p className="text-sm">
            {source.failure === 'missing' ? m.research_missing() : m.knowledge_reference_pasteUnavailable()}
          </p>
          {writable && request.citation?.publicationId && (
            <KnowledgeDetails label={m.knowledge_reference_exact()}>
              <p dir="ltr" className="select-all font-mono text-xs">
                {sourceHref(request)}
              </p>
            </KnowledgeDetails>
          )}
          <Button type="button" variant="outline" className={knowledgeControl} onClick={onRetry}>
            {m.knowledge_retry()}
          </Button>
        </div>
      )}
      {document && (
        <>
          {review || !choices.length || (blockId && !selected) ? (
            <p className="text-sm font-medium">
              {blockId ? m.knowledge_public_compare_passage() : m.knowledge_reference_whole()}
              {blockId && (
                <>
                  {' '}
                  · <bdi>{blockId}</bdi>
                </>
              )}
            </p>
          ) : (
            <SourcePassage choices={choices} blockId={blockId} onSelect={onSelect} />
          )}
          {preview && (
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">{m.research_preview()}</p>
              <PassagePreview text={preview} />
            </div>
          )}
          <SelectedConnections {...trail} />
          {!review && onAdd && choices.some(available) && (
            <KnowledgeDetails label={m.research_list_add()} onReveal={() => setAdding(true)}>
              {adding && (
                <SourcePassage
                  choices={choices.filter(available)}
                  blockId={undefined}
                  adding
                  onSelect={(id) => {
                    if (id) onAdd(sourceHref(exactSource(document, request.locale, id)));
                  }}
                />
              )}
            </KnowledgeDetails>
          )}
          {!review && <VersionTrail {...trail} />}
          {!review && onAdd && <CitedSources add={onAdd} document={document} locale={request.locale} />}
        </>
      )}
      {source.prior && (
        <Button
          type="button"
          variant="outline"
          className={knowledgeControl}
          aria-haspopup="dialog"
          onClick={(event) => trail.onSwitch(event.currentTarget, true)}
        >
          {replacementLabels[getLocale()].previous}
        </Button>
      )}
      {writable && previous && (
        <div className="space-y-1 text-sm">
          <p className="font-medium">
            {copy.previous} · {labels[previous]}
          </p>
          {document && <p>{copy.reassess}</p>}
        </div>
      )}
      {writable &&
        (review ? (
          <div className="space-y-1">
            {finding && !previous && <p className="font-semibold">{labels[finding]}</p>}
            {comment && (
              <p dir="auto" className="whitespace-pre-wrap">
                {comment}
              </p>
            )}
          </div>
        ) : (
          <AssessmentEditor source={source} onAssess={onAssess} onComment={onComment} />
        ))}
      {document && review && <VersionTrail {...trail} />}
      {!review && (document || source.failure) && (
        <Button
          type="button"
          variant="ghost"
          className={knowledgeControl + ' text-muted-foreground'}
          onClick={onRemove}
        >
          {m.knowledge_reference_remove()}
        </Button>
      )}
    </article>
  );
}

export function AssessmentEditor({
  source: { document, finding, comment },
  onAssess,
  onComment,
}: Pick<Props, 'onAssess' | 'onComment'> & { source: Source }) {
  const labels = findingLabels();
  return (
    <div className="space-y-3">
      {document && (
        <div role="group" aria-label={m.research_assessment()} className="space-y-1">
          <p className="text-sm font-medium">{m.research_assessment()}</p>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(labels) as Finding[]).map((key) => (
              <Button
                type="button"
                key={key}
                aria-pressed={finding === key}
                variant={finding === key ? 'default' : 'outline'}
                className={knowledgeControl}
                onClick={() => onAssess(key)}
              >
                {labels[key]}
              </Button>
            ))}
          </div>
        </div>
      )}
      {(document || comment) && (
        <label className="grid gap-1.5 text-sm font-medium">
          {m.research_comment()}
          <Textarea
            rows={2}
            className="min-h-16 font-normal"
            maxLength={researchTextLimits.comment}
            value={comment}
            onChange={(e) => onComment(e.target.value)}
          />
        </label>
      )}
    </div>
  );
}
