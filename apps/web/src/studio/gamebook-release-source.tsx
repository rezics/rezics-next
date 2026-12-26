import { useEffect, useState } from 'react';
import { documentText, type DocumentSnapshot } from '@rezics/document';
import { readChoice, readVariant, type ChoiceOption } from '@rezics/narrata';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import type { Locale } from '../paraglide/runtime.js';
import { manuscriptPlacementLink } from './book-toc';
import type { GamebookProblem } from './gamebook-release';
import { hostedOutlineWindowNative } from './hosted-actions';
import type { HostedOwnerViewer } from './hosted-contract';
import { createDraftSource, DraftIssue, type DraftChapter } from './narrata-draft';
import { sourceHash, sourceMarker } from './narrata-source-address';
import { choiceCopy } from './narrata-choice-copy';
import { authorCopy } from './narrata-author-copy';
import { trialCopy } from './narrata-trial-copy';

export type ReleaseSource = {
  catalogueId: string;
  revision: string;
  viewer: HostedOwnerViewer;
  current: () => boolean;
  bookHref?: string | undefined;
};

type Excerpt = { text: string; option?: ChoiceOption };
function excerpt(body: DocumentSnapshot, problem: GamebookProblem): Excerpt | undefined {
  const marker = sourceMarker(body, problem);
  if (!marker) return;
  const block = body.doc.content?.find((item) => item.attrs?.id === marker);
  if (!block) return;
  const choice = readChoice(block);
  const variant = readVariant(block);
  const option = choice?.options.find((item) => item.id === problem.optionId);
  if (option) return { text: option.label, option };
  if (choice) return { text: choice.options.map(({ label }) => label).join(' / ') };
  if (variant) return { text: String(block.attrs?.fallback) };
  return { text: documentText({ ...body, doc: { type: 'doc', content: [block] } }) };
}

const comparisons = { eq: '=', ne: '≠', gt: '>', ge: '≥', lt: '<', le: '≤', add: '+=', set: '←' };
function ruleDifference(locale: Locale, a?: ChoiceOption, b?: ChoiceOption) {
  if (!a || !b) return;
  for (const name of ['visibleIf', 'enabledIf', 'effects'] as const) {
    const before = a[name] ?? [];
    const after = b[name] ?? [];
    for (let i = 0; i < Math.max(before.length, after.length); i++) {
      const x = before[i],
        y = after[i];
      if (x && y && x.key === y.key && x.op === y.op && x.value === y.value) continue;
      const format = (rule: typeof x) => (rule ? rule.key + ' ' + comparisons[rule.op] + ' ' + rule.value : '—');
      return {
        title: name === 'effects' ? authorCopy[locale].effect : choiceCopy[locale][name],
        before: format(x),
        after: format(y),
        ruleGroup: name,
        ruleRow: String(i),
        rulePart: x?.key !== y?.key ? ('key' as const) : x?.op !== y?.op ? ('op' as const) : ('value' as const),
      };
    }
  }
}

type SourceView = {
  problem: GamebookProblem;
  row: DraftChapter;
  text: string | undefined;
  comparison?: { language: string | null; difference: ReturnType<typeof ruleDifference> };
};

/** Show only the indicated version and language. An inaccessible candidate never falls back to today's head. */
export function GamebookReleaseSource({
  source,
  problem,
  locale,
}: {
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
    const load = async () => {
      const row = await book.chapter(problem.occurrenceId, problem.language ?? null, signal);
      if (problem.language && problem.language !== row.language) return;
      const snippet =
        problem.reason === 'empty_entry' && !problem.choicePointId
          ? undefined
          : excerpt((await book.read(row, signal)).body, problem);
      const view: SourceView = { problem, row, text: snippet?.text };
      if (problem.reason === 'translation_mismatch' && snippet?.option && row.language) {
        try {
          const canonical = await book.chapter(problem.occurrenceId, null, signal);
          const baseline = excerpt((await book.read(canonical, signal)).body, problem);
          view.comparison = {
            language: canonical.language,
            difference: ruleDifference(locale, baseline?.option, snippet.option),
          };
        } catch (error) {
          // A failed comparison can still leave a verified source for the mismatched translation.
          if (signal.aborted || (error instanceof DraftIssue && error.kind === 'retired')) return;
        }
      }
      if (!signal.aborted && current()) setOrigin(view);
    };
    void load().catch(() => {
      // A diagnostic address survives loss of body access. Never reveal a substitute.
    });
    return () => request.abort();
  }, [catalogueId, revision, viewer, current, problem, locale]);

  const selected = current?.() && origin?.problem === problem ? origin : undefined;
  const difference = selected?.comparison?.difference;
  const link =
    bookHref && revision && selected && 'documentId' in selected.row.target
      ? manuscriptPlacementLink(bookHref, problem.occurrenceId, revision).href +
        sourceHash({
          ...problem,
          ...(problem.reason === 'missing_destination'
            ? { field: 'destination' as const }
            : difference
              ? {
                  field: 'rules' as const,
                  ruleGroup: difference.ruleGroup,
                  ruleRow: difference.ruleRow,
                  rulePart: difference.rulePart,
                }
              : {}),
        })
      : null;
  return (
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
            {selected.comparison?.language} · <bdi>{difference.before}</bdi>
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
      <NativeDisclosure label={copy.coordinates}>
        <pre className="text-xs whitespace-pre-wrap">
          {JSON.stringify({ ...problem, revision, bodyRevision: selected?.row.target.revisionId }, null, 2)}
        </pre>
      </NativeDisclosure>
    </div>
  );
}
