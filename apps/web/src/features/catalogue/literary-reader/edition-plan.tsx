import { useQuery } from '@tanstack/react-query';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useState } from 'react';
import type { ChapterBook } from '../../../books/reader/chapter-discovery';
import { SaveReadingPlan, planCopy } from '../../../library/reading-plan';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { Caption } from './edition-caption';
import type { Entry } from './edition-chapters';
import { readEditionPlan } from './edition-plan-read';
import type { EditionPlan, EditionPoint, EditionSelection } from './edition-selection';

type Props = {
  selection: EditionSelection;
  update: (next: EditionSelection) => void;
  books: ChapterBook[];
  pair: EditionPoint[];
  generation: string;
  viewer: string | null;
  locale: Locale;
};

export function EditionReadingPlan({ selection, update, pair, ...props }: Props) {
  const { points } = selection;
  const { locale } = props;
  const o = { locale };
  const plan = selection.plan ?? { all: points.length > 2, open: false, order: points.map((_, index) => index) };
  const change = (next: Partial<EditionPlan>) => update({ ...selection, plan: { ...plan, ...next } });
  const chosen = plan.all ? points : pair;
  const editable = plan.all || points.length === 2;
  const copy = planCopy[locale];
  return (
    <details
      className="min-w-0 border-t text-sm"
      open={plan.open}
      onToggle={(event) => {
        if (event.currentTarget.open !== plan.open) change({ open: event.currentTarget.open });
      }}
    >
      <NativeDisclosureSummary className="ui-touch-target w-fit gap-2 py-2 font-medium">
        {copy.plan}
      </NativeDisclosureSummary>
      {plan.open && (
        <div className="min-w-0 max-w-3xl space-y-2">
          {points.length > 2 && (
            <RadioGroup
              aria-label={copy.plan}
              className="flex flex-wrap gap-x-4 gap-y-1"
              value={plan.all ? 'all' : 'pair'}
              onValueChange={(value) => change({ all: value === 'all' })}
            >
              <label className="ui-touch-target flex cursor-pointer items-center gap-2">
                <RadioGroupItem value="pair" />
                {m.subject_compare_chapter_plan_pair({}, o)}
              </label>
              <label className="ui-touch-target flex cursor-pointer items-center gap-2">
                <RadioGroupItem value="all" />
                {m.subject_compare_chapter_plan_all({ count: points.length }, o)}
              </label>
            </RadioGroup>
          )}
          <Review
            {...props}
            key={JSON.stringify([props.generation, chosen])}
            points={chosen}
            order={editable ? plan.order : [0, 1]}
            move={editable ? (order) => change({ order }) : undefined}
          />
        </div>
      )}
    </details>
  );
}

function readingLabels(entries: Entry[], locale: Locale) {
  const labels: string[] = [];
  let assignment = '';
  for (const [index, item] of entries.entries()) {
    const chapter = [
      item.row.position,
      item.row.label || m.subject_value_unlabelled({}, { locale }),
      item.ordinal && m.literary_edition_chapters_entry({ number: item.ordinal }, { locale }),
    ]
      .filter(Boolean)
      .join(' · ');
    const label = [item.edition, chapter].filter(Boolean).join(' · ');
    labels.push(label);
    // Repeat the edition whenever the order switches sides, even for editions with the same name.
    if (entries[index - 1]?.holder === item.holder) assignment += ' + ' + chapter;
    else assignment += (index ? ' / ' : '') + label;
  }
  // A List schedule treats a second line as a discussion prompt.
  return { labels, assignment: assignment.replace(/[\s\p{Cc}]+/gu, ' ').trim() };
}

function Review({
  books,
  points,
  order,
  move,
  generation,
  viewer,
  locale,
}: Pick<Props, 'books' | 'generation' | 'viewer' | 'locale'> & {
  points: EditionPoint[];
  order: number[];
  move: ((order: number[]) => void) | undefined;
}) {
  const o = { locale };
  const copy = planCopy[locale];
  const [changed, setChanged] = useState(false);
  const query = useQuery({
    queryKey: ['edition-plan', generation, books, points],
    queryFn: ({ signal }) => readEditionPlan(books, points, locale, signal),
    retry: false,
    networkMode: 'always',
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (query.isPending) return <p role="status">{m.discovery_loading({}, o)}</p>;
  const entries = query.isError ? null : query.data;
  const complete = entries && entries.every((entry) => entry !== null);
  async function verify() {
    // A cancelled read must never authorize delivery using the previous query result.
    const fresh = await query.refetch({ throwOnError: true }).catch(() => undefined);
    if (!fresh?.isSuccess) return false;
    const same = JSON.stringify(fresh.data) === JSON.stringify(entries);
    setChanged(!same);
    return same;
  }

  return (
    <>
      {move && <p className="text-muted-foreground">{m.subject_compare_chapter_plan_order({}, o)}</p>}
      {entries && (
        <ol className="divide-y border-y" aria-live="polite">
          {order.map((index, rank) => {
            const item = entries[index];
            const point = points[index]!;
            const book = books.find((b) => b.id === point.holder);
            return (
              <li key={index} className="flex min-w-0 items-center gap-2 py-2">
                <span className="text-muted-foreground tabular-nums">{rank + 1}.</span>
                <div className="grid min-w-0 flex-1 gap-1">
                  <bdi className="text-xs text-muted-foreground">{book?.label}</bdi>
                  {item ? <Caption entry={item} locale={locale} /> : <span>{copy.missing}</span>}
                </div>
                {move &&
                  item &&
                  ([-1, 1] as const).map((delta) => {
                    const target = rank + delta;
                    const disabled = target < 0 || target >= order.length;
                    return (
                      <Button
                        key={delta}
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="ui-touch-target aria-disabled:opacity-30"
                        aria-disabled={disabled}
                        aria-label={[
                          delta === -1 ? m.library_member_move_up({}, o) : m.library_member_move_down({}, o),
                          rank + 1,
                          book?.label,
                          item.row.position,
                          item.row.label,
                        ].join(' · ')}
                        onClick={() => {
                          if (disabled) return;
                          const next = [...order];
                          next.splice(rank, 1);
                          next.splice(target, 0, index);
                          move(next);
                        }}
                      >
                        {delta === -1 ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
                      </Button>
                    );
                  })}
              </li>
            );
          })}
        </ol>
      )}
      {query.isFetching && <p role="status">{m.discovery_loading({}, o)}</p>}
      {changed && complete && <p role="alert">{copy.changed}</p>}
      {!complete ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert">{query.isError ? m.subject_section_failed({}, o) : copy.changed}</p>
          <Button
            type="button"
            className="ui-control"
            variant="outline"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {m.subject_section_retry({}, o)}
          </Button>
        </div>
      ) : (
        <SaveReadingPlan
          context={books[0]!.context}
          viewer={viewer}
          locale={locale}
          title={books.map((book) => book.label).join(' / ')}
          beforeHandoff={verify}
          comparison={{
            editions: books.map(({ id, label }) => ({ id, label })),
            ...readingLabels(
              order.map((index) => entries[index]!),
              locale,
            ),
            // A failed refresh must not unmount an in-progress append or lose a pending receipt.
            verify: async () => {
              const fresh = await readEditionPlan(books, points, locale, new AbortController().signal);
              return JSON.stringify(fresh) === JSON.stringify(entries);
            },
          }}
          stops={order.map((index) => {
            const item = entries[index]!;
            return {
              chapterId: item.row.id,
              statementId: item.row.statement,
              holderId: item.holder,
              label: item.edition,
            };
          })}
        />
      )}
    </>
  );
}
