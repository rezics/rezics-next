import { useLayoutEffect, useRef, useState } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PassagePreview } from '../passage-preview';
import { knowledgePublicDisclosure, sameKnowledgeRequest } from '../public-read';
import { KnowledgeDetails, knowledgeActionLink, knowledgeControl } from '../workspace';
import { researchTarget } from './draft';
import { checkSource, duplicate, passages, priorReading, sourceHref, type PriorReading, type Source } from './evidence';
import { findingLabels } from './source';
import { replacementLabels } from './replacement-labels';
import { workingLabels } from './working-labels';

export type Replacement = {
  index: number;
  target: PriorReading;
  restore: boolean;
  trigger: HTMLButtonElement;
};

// A version offered as current must still be current. Restoring an older pin only
// needs that exact publication. Neither path may adopt a different disclosure.
export async function confirmReplacement(choice: Replacement, preview: Source, sources: Source[]) {
  const original = sources[choice.index]!;
  const { request } = choice.target;
  if (
    !preview.document ||
    !sameKnowledgeRequest(preview.request, request) ||
    request.documentId !== original.request.documentId ||
    request.revisionId === original.request.revisionId ||
    duplicate(sources, request)
  )
    return null;
  const [fresh, live] = await Promise.all([
    checkSource(choice.target),
    choice.restore
      ? null
      : checkSource({
          request: { documentId: request.documentId, revisionId: null, locale: request.locale },
          comment: '',
        }),
  ]);
  const expected = knowledgePublicDisclosure(preview.document);
  if (!fresh.document || knowledgePublicDisclosure(fresh.document) !== expected) return null;
  if (
    live &&
    (!live.document || !researchTarget(request, live.document) || knowledgePublicDisclosure(live.document) !== expected)
  )
    return null;
  return { ...fresh, prior: priorReading(original) };
}

function Reading({
  row,
  heading,
  peers,
  writable,
}: {
  row: Source;
  heading: string;
  peers: string[];
  writable: boolean;
}) {
  const { document, request, comment } = row;
  const block = request.citation?.blockId;
  const choices = document ? passages(document) : [];
  const text = block
    ? choices.find((entry) => entry.id === block)?.text
    : choices
        .slice(0, 3)
        .map((entry) => entry.text)
        .join(' … ');
  const finding = row.finding ?? row.previousFinding;
  return (
    <section className="min-w-0 space-y-1 border-t border-border pt-2 text-sm [overflow-wrap:anywhere] md:space-y-2 md:pt-3">
      <h3 className="font-semibold">{heading}</h3>
      {document ? (
        <a className={knowledgeActionLink} href={sourceHref(request)} rel="noreferrer" target="_blank">
          <bdi>{document.title}</bdi>
        </a>
      ) : (
        <p role="alert">{row.failure === 'missing' ? m.research_missing() : m.research_report_unchecked()}</p>
      )}
      <p className="text-muted-foreground">
        {document && (
          <>
            <time dateTime={document.publishedAt}>
              {new Intl.DateTimeFormat(request.locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
                new Date(document.publishedAt),
              )}
            </time>{' '}
            ·{' '}
          </>
        )}
        <bdi dir="ltr" className="font-mono text-xs">
          {shortenIdentifier(request.revisionId!, peers)}
        </bdi>
        {' · '}
        <bdi>{block ?? m.knowledge_reference_whole()}</bdi>
      </p>
      <PassagePreview text={text} />
      {writable && finding && (
        <p className="font-medium">
          {(row.previousFinding || !document) && <>{workingLabels[getLocale()].previous} · </>}
          {findingLabels()[finding]}
        </p>
      )}
      {writable && comment && (
        <p dir="auto" className="whitespace-pre-wrap">
          {comment}
        </p>
      )}
      <KnowledgeDetails label={m.knowledge_reference_exact()}>
        <p dir="ltr" className="select-all font-mono text-xs">
          {sourceHref(request)}
        </p>
      </KnowledgeDetails>
    </section>
  );
}

export function ReplacementReview({
  choice,
  sources,
  writable,
  close,
}: {
  choice: Replacement | null;
  sources: Source[];
  writable: boolean;
  close: (result: Source | 'refused' | null) => void;
}) {
  const labels = replacementLabels[getLocale()];
  const [checked, setChecked] = useState<{ choice: Replacement; source: Source }>();
  const trigger = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (!choice) {
      setChecked(undefined);
      return;
    }
    trigger.current = choice.trigger;
    let active = true;
    queueMicrotask(async () => {
      if (!active) return;
      const source = await checkSource(choice.target);
      if (active) setChecked({ choice, source });
    });
    return () => {
      active = false;
    };
  }, [choice]);
  const preview = checked && checked.choice === choice ? checked.source : null;
  const original = choice && sources[choice.index];
  const peers = original && choice ? [original.request.revisionId!, choice.target.request.revisionId!] : [];
  const repeated = preview && duplicate(sources, preview.request);
  const whole =
    choice && !choice.restore && original?.request.citation?.blockId && !choice.target.request.citation?.blockId;
  function cancel() {
    if (preview?.failure) trigger.current = null;
    close(preview?.failure ? 'refused' : null);
  }
  return (
    <ResponsiveDialog
      open={!!choice}
      onOpenChange={(open) => {
        if (!open) cancel();
      }}
      title={
        <>
          {choice?.restore ? labels.previous : labels.review} {choice && '[' + (choice.index + 1) + ']'}
        </>
      }
      description={labels.scope}
      finalFocus={() => trigger.current ?? false}
      closeLabel={m.editor_workbench_close()}
      className="md:max-w-3xl"
    >
      {choice && original && (
        <div className="space-y-2 md:space-y-4">
          <div className="grid gap-2 md:grid-cols-2 md:gap-6">
            <Reading row={original} heading={labels.active} peers={peers} writable={writable} />
            {preview ? (
              <Reading
                row={preview}
                heading={choice.restore ? labels.earlier : m.knowledge_live_kind()}
                peers={peers}
                writable={writable}
              />
            ) : (
              <p role="status">{m.knowledge_reference_loading()}</p>
            )}
          </div>
          {repeated && <p role="alert">{m.research_duplicate()}</p>}
          {whole && <p className="text-sm">{m.research_version_missing()}</p>}
          {writable && preview?.document && !repeated && <p className="text-sm">{labels.reassess}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button className={knowledgeControl} variant="outline" onClick={cancel}>
              {m.editor_cancel()}
            </Button>
            {preview?.document && !repeated && (
              <Button
                className={knowledgeControl}
                onClick={() => {
                  trigger.current = null;
                  close(preview);
                }}
              >
                {choice.restore ? labels.restore : whole ? labels.whole : labels.replace}
              </Button>
            )}
          </div>
        </div>
      )}
    </ResponsiveDialog>
  );
}
