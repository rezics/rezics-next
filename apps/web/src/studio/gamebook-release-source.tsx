import { useEffect, useState, type ReactNode } from 'react';
import { documentText, type DocumentSnapshot } from '@rezics/document';
import { readChoice, readVariant, type Condition, type Effect } from '@rezics/narrata';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import type { Locale } from '../paraglide/runtime.js';
import { manuscriptPlacementLink } from './book-toc';
import type { GamebookProblem } from './gamebook-release';
import { hostedOutlineWindowNative } from './hosted-actions';
import type { HostedOwnerViewer } from './hosted-contract';
import { createDraftSource, DraftIssue, type DraftChapter } from './narrata-draft';
import { sourceHash, sourceMarker } from './narrata-source-address';
import { ruleLabel } from './narrata-rule-text';
import { compareReleaseRules } from './gamebook-release-rules';
import { trialCopy } from './narrata-trial-copy';
import { translationAttachmentHelp } from './gamebook-release-copy';

export type ReleaseSource = {
  catalogueId: string;
  revision: string;
  viewer: HostedOwnerViewer;
  current: () => boolean;
  bookHref?: string | undefined;
};

type Rule = Condition | Effect;
type Excerpt = { text: string; rules?: Rule[] | undefined };
function excerpt(body: DocumentSnapshot, problem: GamebookProblem): Excerpt | undefined {
  const marker = sourceMarker(body, problem);
  if (!marker) return;
  const block = body.doc.content?.find((item) => item.attrs?.id === marker);
  if (!block) return;
  const choice = readChoice(block);
  const variant = readVariant(block);
  const option = choice?.options.find((item) => item.id === problem.optionId);
  const { ruleGroup } = problem;
  if (option) return { text: option.label, rules: ruleGroup && ruleGroup !== 'when' ? option[ruleGroup] : undefined };
  if (choice) return { text: choice.options.map(({ label }) => label).join(' / ') };
  const alternative = variant?.alternatives.find((item) => item.id === problem.alternativeId);
  if (alternative) return { text: alternative.text, rules: alternative.when };
  if (variant) return { text: String(block.attrs?.fallback) };
  return { text: documentText({ ...body, doc: { type: 'doc', content: [block] } }) };
}

type SourceView = {
  problem: GamebookProblem;
  source: ReleaseSource;
  row: DraftChapter;
  destinationTitle?: string;
  text: string | undefined;
  comparison?: { language: string | null; title: string; before: string; after: string };
};

/** Show only the indicated version and language. An inaccessible candidate never falls back to today's head. */
export function GamebookReleaseSource({
  source,
  problem,
  locale,
  resolveDestination,
  describe,
}: {
  resolveDestination: boolean;
  describe?: ((origin?: string, destination?: string) => ReactNode) | undefined;
  source: ReleaseSource | undefined;
  problem: GamebookProblem;
  locale: Locale;
}) {
  const copy = trialCopy(locale);
  const [origin, setOrigin] = useState<SourceView>();
  const { catalogueId, revision, viewer, current, bookHref } = source ?? {};
  useEffect(() => {
    if (!catalogueId || !revision || !viewer || !current?.() || problem.reason === 'missing_entry') return;
    const request = new AbortController();
    const { signal } = request;
    const book = createDraftSource({
      viewer,
      current,
      locale,
      outline: { catalogueId, revision, native: hostedOutlineWindowNative },
    });
    const readDefault = async (id: string) => {
      try {
        const chapter = await book.chapter(id, null, signal);
        const { body } = await book.read(chapter, signal);
        return { title: chapter.title, language: chapter.language, body };
      } catch (error) {
        if (signal.aborted || (error instanceof DraftIssue && error.kind === 'retired')) throw error;
        // A missing comparison or linked option must not hide the verified translation.
        return undefined;
      }
    };
    const load = async () => {
      const row = await book.chapter(problem.occurrenceId, problem.language ?? null, signal);
      if (problem.language && problem.language !== row.language) return;
      const snippet =
        problem.reason === 'empty_entry' && !problem.choicePointId
          ? undefined
          : excerpt((await book.read(row, signal)).body, problem);
      const view: SourceView = {
        problem,
        source: { catalogueId, revision, viewer, current },
        row,
        text: snippet?.text,
      };
      if (resolveDestination && problem.destinationId) {
        // Back can restore a staged issue without its selection page. Read one exact
        // placement, even when the author is working at the end of a long outline.
        try {
          const destination = await book.chapter(problem.destinationId, null, signal);
          view.destinationTitle = destination.title;
        } catch (error) {
          if (signal.aborted || (error instanceof DraftIssue && error.kind === 'retired')) return;
          // A removed placement has only its original identifier.
        }
      }
      const { ruleGroup, ruleRow } = problem;
      if (problem.reason === 'translation_mismatch' && ruleGroup && ruleRow !== undefined && snippet && row.language) {
        const canonical = await readDefault(problem.occurrenceId);
        const baseline = canonical && excerpt(canonical.body, problem);
        const before = baseline?.rules?.[ruleRow];
        const after = snippet.rules?.[ruleRow];
        if (canonical && baseline && (before || after)) {
          const difference = await compareReleaseRules(locale, before, after, async (id) =>
            id === problem.occurrenceId ? canonical : readDefault(id),
          );
          view.comparison = { language: canonical.language, title: ruleLabel(locale, ruleGroup), ...difference };
        }
      }
      if (!signal.aborted && current()) setOrigin(view);
    };
    void load().catch(() => {
      // A diagnostic address survives loss of body access. Never reveal a substitute.
    });
    return () => request.abort();
  }, [catalogueId, revision, viewer, current, problem, locale, resolveDestination]);

  const selected =
    origin?.problem === problem &&
    origin.source.catalogueId === catalogueId &&
    origin.source.revision === revision &&
    origin.source.viewer === viewer &&
    origin.source.current === current &&
    current?.()
      ? origin
      : undefined;
  const difference = selected?.comparison;
  const link =
    bookHref && revision && selected && 'documentId' in selected.row.target
      ? manuscriptPlacementLink(bookHref, problem.occurrenceId, revision).href +
        sourceHash({
          ...problem,
          ...(problem.reason === 'missing_destination'
            ? { field: 'destination' as const }
            : problem.ruleGroup
              ? { field: 'rules' as const }
              : {}),
        })
      : null;
  return (
    <>
      {describe?.(selected?.row.title, selected?.destinationTitle)}
      <div className="mt-2 space-y-1 text-sm text-foreground">
        {selected?.text && (
          <p lang={selected.row.language ?? undefined} className="border-s-2 ps-2">
            {selected.text}
          </p>
        )}
        {selected && difference && (
          <div className="grid gap-1">
            <strong>{difference.title}</strong>
            <p>
              {difference.language} · <bdi>{difference.before}</bdi>
            </p>
            <p>
              {selected.row.language} · <bdi>{difference.after}</bdi>
            </p>
          </div>
        )}
        {link && (
          <a
            className="studio-skip inline-flex min-h-11 flex-wrap items-center gap-x-1"
            href={link}
            target="_blank"
            rel="noopener"
            onClick={(event) => {
              if (!current?.()) event.preventDefault();
            }}
          >
            {copy.source} · <bdi>{selected?.row.title}</bdi>
          </a>
        )}
        {link && problem.reason === 'translation_mismatch' && problem.language && (
          <p className="text-muted-foreground">{translationAttachmentHelp(locale)}</p>
        )}
        <NativeDisclosure label={copy.coordinates}>
          <pre className="text-xs whitespace-pre-wrap">
            {JSON.stringify({ ...problem, revision, bodyRevision: selected?.row.target.revisionId }, null, 2)}
          </pre>
        </NativeDisclosure>
      </div>
    </>
  );
}
