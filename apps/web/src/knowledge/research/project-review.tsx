import { ChevronRight } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { PassagePreview } from '../passage-preview';
import { knowledgeControl } from '../workspace';
import { researchTextLimits } from './draft';
import { passages, sourceHref, type Source, type VersionCheck } from './evidence';
import { projectReviewLabels } from './project-review-labels';
import { Reading } from './replacement';
import { replacementLabels } from './replacement-labels';
import { AssessmentEditor, findingLabels } from './source';
import type { WorkingComparison } from './working-file';
import { workingLabels } from './working-labels';

export function publicationStatus(row: Source, version: VersionCheck) {
  const copy = projectReviewLabels[getLocale()];
  if (!row.document)
    return row.failure === 'missing' ? m.knowledge_history_reference_unavailable() : m.research_report_unchecked();
  if (version.state === 'unknown') return m.research_version_unknown();
  if (version.state === 'current') return m.knowledge_live_kind();
  const block = row.request.citation?.blockId;
  if (!block) return m.research_version_changed();
  const original = passages(row.document).find((item) => item.id === block);
  if (!original || !version.text) return copy.missing;
  return original.text === version.text ? copy.same : copy.changed;
}

type Props = WorkingComparison & {
  versions: VersionCheck[];
  checkedAt: string;
  peers: string[];
  status: string[];
  edit: () => void;
  review: () => void;
  refresh: () => void;
  compare: (index: number, trigger: HTMLButtonElement) => void;
  update: (index: number, row: Source) => void;
  conclude: (text: string) => void;
};

export function ProjectReview({
  sources,
  claim,
  conclusion,
  versions,
  checkedAt,
  peers,
  status,
  review,
  refresh,
  edit,
  compare,
  update,
  conclude,
}: Props) {
  const locale = getLocale();
  const copy = projectReviewLabels[locale];
  const labels = findingLabels();
  const [kept, setKept] = useState<string[]>([]);
  const [index, setIndex] = useState(() => {
    const changed = sources.findIndex((row, i) => row.document && versions[i]?.state === 'different');
    return changed >= 0
      ? changed
      : Math.max(
          0,
          sources.findIndex((row, i) => !row.document || versions[i]?.state === 'unknown' || !row.finding),
        );
  });
  const panel = useRef<HTMLElement>(null);
  function show(i: number) {
    setIndex(i);
    requestAnimationFrame(() => {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: 'center' });
    });
  }
  const row = sources[index];
  const version = versions[index];
  const different = row?.document && version?.state === 'different' ? version : undefined;
  const deciding = different && row && !kept.includes(sourceHref(row.request));
  const assessment = row && (
    <div className="space-y-2">
      {row.previousFinding && (
        <p className="text-sm">
          {workingLabels[locale].previous} · {labels[row.previousFinding]}
        </p>
      )}
      {deciding || !row.document ? (
        <p dir="auto" className="whitespace-pre-wrap">
          {row.comment}
        </p>
      ) : (
        <AssessmentEditor
          source={row}
          onAssess={(finding) => update(index, { ...row, finding })}
          onComment={(comment) => update(index, { ...row, comment })}
        />
      )}
    </div>
  );
  const next = sources
    .map((_, i) => (index + 1 + i) % sources.length)
    .find((i) => {
      const source = sources[i]!;
      return (
        i !== index &&
        source.document &&
        (!source.finding || (versions[i]?.state === 'different' && !kept.includes(sourceHref(source.request))))
      );
    });
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 data-review tabIndex={-1} className="text-xl font-semibold">
          {copy.start}
        </h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className={knowledgeControl} onClick={edit}>
            {m.research_edit()}
          </Button>
          <Button variant="outline" className={knowledgeControl} onClick={refresh}>
            {m.knowledge_restore_review_again()}
          </Button>
        </div>
      </div>
      {claim && (
        <p dir="auto" className="text-lg font-medium">
          {claim}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        {m.research_report_checked({
          date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
            new Date(checkedAt),
          ),
        })}{' '}
        · {copy.scope}
      </p>
      <ol className="divide-y divide-border border-y border-border">
        {sources.map((source, i) => {
          const path = sourceHref(source.request);
          const current = index === i;
          const decision = kept.includes(path) ? copy.kept : undefined;
          const previous = source.previousFinding ?? (!source.document ? source.finding : undefined);
          return (
            <li key={path}>
              <button
                type="button"
                aria-current={current ? 'step' : undefined}
                className="grid w-full grid-cols-[auto_1fr_auto] items-baseline gap-x-3 gap-y-1 rounded-md px-2 py-3 text-start text-sm hover:bg-muted aria-[current=step]:bg-muted aria-[current=step]:border-foreground border-s-2 border-transparent focus-visible:outline-2 focus-visible:outline-ring md:grid-cols-[auto_2fr_1.4fr_1fr_auto]"
                onClick={() => show(i)}
              >
                <span className="row-span-3 tabular-nums text-muted-foreground md:row-span-1">[{i + 1}]</span>
                <span className="min-w-0 font-medium">
                  <bdi>{source.document?.title ?? m.knowledge_history_reference_unavailable()}</bdi>{' '}
                  <bdi dir="ltr" className="font-mono text-xs text-muted-foreground">
                    {shortenIdentifier(source.request.revisionId!, peers)}
                  </bdi>
                  {source.request.citation?.blockId && (
                    <>
                      {' '}
                      · <bdi>{source.request.citation.blockId}</bdi>
                    </>
                  )}
                </span>
                <span
                  className={versions[i]?.state === 'current' && !decision ? 'text-muted-foreground' : 'font-semibold'}
                >
                  {decision ?? status[i]}
                </span>
                <span>
                  {previous
                    ? workingLabels[locale].previous + ' · ' + labels[previous]
                    : source.finding
                      ? labels[source.finding]
                      : source.document
                        ? copy.pending
                        : null}
                </span>
                <ChevronRight
                  aria-hidden
                  className="col-start-3 row-start-1 row-span-3 size-4 self-center text-muted-foreground md:col-start-5 md:row-span-1 rtl:rotate-180"
                />
              </button>
            </li>
          );
        })}
      </ol>
      <section
        ref={panel}
        tabIndex={-1}
        data-project-reading
        className="space-y-4 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        {row && version ? (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              <Reading
                row={row}
                heading={'[' + (index + 1) + '] ' + replacementLabels[locale].active}
                peers={peers}
                writable={false}
              />
              {different ? (
                <div className="min-w-0 space-y-2 border-t border-border pt-3 text-sm">
                  <h3 className="font-semibold">
                    {m.knowledge_live_kind()} ·{' '}
                    <bdi dir="ltr" className="font-mono text-xs">
                      {shortenIdentifier(different.request.revisionId!, peers)}
                    </bdi>
                  </h3>
                  <p>{status[index]}</p>
                  <PassagePreview text={different.text} />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      className={knowledgeControl}
                      variant="outline"
                      aria-haspopup="dialog"
                      onClick={(event) => compare(index, event.currentTarget)}
                    >
                      {replacementLabels[locale].review}
                    </Button>
                    {deciding ? (
                      <Button
                        className={knowledgeControl}
                        onClick={() => {
                          setKept([...kept, sourceHref(row.request)]);
                          show(index);
                        }}
                      >
                        {copy.keep}
                      </Button>
                    ) : (
                      <span role="status" className="self-center">
                        {copy.kept}
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3 border-t border-border pt-3">
                  {row.document && <p className="text-sm font-semibold">{status[index]}</p>}
                  {assessment}
                </div>
              )}
            </div>
            {different && assessment}
            <div className="flex flex-wrap gap-2">
              {next !== undefined && (
                <Button className={knowledgeControl} onClick={() => show(next)}>
                  {copy.next} [{next + 1}]
                </Button>
              )}
              <Button variant="outline" className={knowledgeControl} onClick={() => show(sources.length)}>
                {copy.conclude}
              </Button>
            </div>
          </>
        ) : (
          <>
            <label className="grid gap-2 font-medium">
              {m.research_conclusion()}
              <Textarea
                maxLength={researchTextLimits.conclusion}
                rows={4}
                value={conclusion}
                className="font-normal"
                onChange={(event) => conclude(event.target.value)}
              />
            </label>
            <Button className={knowledgeControl} onClick={review}>
              {m.research_review()}
            </Button>
          </>
        )}
      </section>
    </section>
  );
}
