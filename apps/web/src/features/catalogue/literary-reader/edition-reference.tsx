import { useChapterViewer } from '../../../books/reader/catalogue-contents';
import { SaveReadingPlan, planCopy } from '../../../library/reading-plan';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useRouter } from '@tanstack/react-router';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { ArrowUpRight, BookOpen, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useChapterMatches } from '../../../books/reader/chapter-search';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { restoreHistoryReturnFocus } from '../../../shell/history-return-focus';
import { comparisonHref } from '../subject-comparison/address';
import type { Edition, EditionVisit, Entry, OpenPlacement } from './edition-chapters';
import { editionEntries } from './edition-entries';
import { changeEntry, sameEntry, selectedEntries, type EditionPoint, type EditionSelection } from './edition-selection';

type Choices = {
  selection: EditionSelection;
  editions: Edition[];
  generation: string;
  locale: Locale;
  update: (selection: EditionSelection) => void;
};
type ChoiceProps = Pick<Choices, 'generation' | 'locale'> & { edition: Edition; point: EditionPoint };

/** On Back, reopen only the other selected windows. Readers of one window share the same query. */
function useChoice({ edition, point, generation }: ChoiceProps) {
  const { book, entries, page } = edition;
  const visible = entries.find((entry) => sameEntry(point, entry));
  const resume =
    book && !visible && point.cursor !== edition.startCursor && !entries.some((entry) => entry.cursor === point.cursor);
  const window = useChapterMatches(
    resume && book
      ? {
          book,
          generation,
          viewer: null,
          publicCatalogue: true,
          source: { kind: 'catalogue' },
        }
      : undefined,
    undefined,
    point.cursor,
  );
  const reading = resume ? window : page;
  const entry = resume ? editionEntries(book, window).find((item) => sameEntry(point, item)) : visible;
  const pending = !!book && reading.busy;
  return {
    entry: !book || reading.failed || pending ? undefined : entry,
    pending,
    controls: (reading.failed || reading.preparing) && reading.controls,
  };
}

function Caption({ entry, locale }: { entry: Entry; locale: Locale }) {
  const { row, kind, ordinal } = entry;
  const o = { locale };
  return (
    <span className="min-w-0 wrap-anywhere">
      <bdi className="me-2 text-muted-foreground tabular-nums">
        {row.position || m.literary_edition_chapters_unknown({}, o)}
      </bdi>{' '}
      <bdi lang={row.lang}>{row.label || m.subject_value_unlabelled({}, o)}</bdi>
      {kind && (
        <bdi lang={kind.language} className="ms-2 text-xs text-muted-foreground">
          {' '}
          {kind.value}
        </bdi>
      )}
      {ordinal && <span className="ms-2 text-xs">{m.literary_edition_chapters_entry({ number: ordinal }, o)}</span>}
    </span>
  );
}

function Choice(props: ChoiceProps & { remove?: () => void }) {
  const { locale, point, remove } = props;
  const { entry, pending, controls } = useChoice(props);
  const o = { locale };
  if (!remove && !entry && controls) return controls;
  const label = entry ? (
    <Caption entry={entry} locale={locale} />
  ) : (
    <span role="status" className="text-muted-foreground">
      {pending ? m.discovery_loading({}, o) : m.subject_compare_chapter_lost({}, o)}
    </span>
  );
  if (remove)
    return (
      <Button
        type="button"
        variant="outline"
        className="ui-control-sm h-auto max-w-full gap-2 py-2 text-start whitespace-normal"
        onClick={remove}
      >
        <X aria-hidden />
        <span className="sr-only">
          {m.subject_compare_chapter_remove({}, o)} · {props.edition.book?.label} ·{' '}
        </span>
        {label}
      </Button>
    );
  return (
    <label className="ui-touch-target flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-muted has-[[data-checked]]:bg-muted has-[[data-checked]]:font-medium">
      <RadioGroupItem value={point.statement} disabled={!entry} />
      {label}
    </label>
  );
}

/** A resumed choice can be outside the first page. Keep it removable without loading intervening pages. */
export function EarlierChoices({ selection, editions, generation, locale, update }: Choices) {
  return editions.map((edition) => {
    const earlier = selectedEntries(selection, edition.id).filter(
      (point) => !edition.entries.some((entry) => sameEntry(point, entry)),
    );
    return (
      earlier.length > 0 && (
        <div key={edition.id} className="flex flex-wrap items-center gap-2 text-sm wrap-anywhere">
          <bdi>{edition.book?.label}</bdi>
          {earlier.map((point) => (
            <Choice
              key={point.statement}
              {...{ point, edition, generation, locale }}
              remove={() => update(changeEntry(selection, point))}
            />
          ))}
        </div>
      )
    );
  });
}

export function EditionReference({
  editions,
  selection,
  generation,
  locale,
  update,
  edit,
  clear,
  visit,
  owner,
  open,
}: Choices & {
  edit: () => void;
  clear: () => void;
  visit: EditionVisit | undefined;
  owner: string;
  open: OpenPlacement;
}) {
  const o = { locale };
  const root = useRef<HTMLDivElement>(null);
  const router = useRouter({ warn: false });
  const sides = editions.map((edition) => {
    const points = selectedEntries(selection, edition.id);
    const point = points.find((p) => p.statement === selection.current[edition.id])!;
    return { points, point, edition, generation, locale };
  });
  const a = useChoice(sides[0]!);
  const b = useChoice(sides[1]!);
  const active = [a.entry, b.entry];
  const [left, right] = active;
  const { viewer, ready } = useChapterViewer();
  const context = editions[0]?.book?.context;
  useEffect(() => {
    if (!router || !root.current || !visit?.selection?.reviewing || a.pending || b.pending) return;
    const container = root.current;
    restoreHistoryReturnFocus(
      router,
      'book-directory',
      container,
      owner,
      () =>
        container.querySelector<HTMLElement>(
          visit.comparing
            ? '[data-compare-chapters]'
            : `[data-holder="${visit.holder}"][data-placement${visit.source ? '-source' : ''}="${visit.statement}"]`,
        ) ??
        container.querySelector<HTMLElement>('[data-selection-action]') ??
        undefined,
    );
  }, [router, owner, visit, a.pending, b.pending, left, right]);
  return (
    <div ref={root} className="grid min-w-0 gap-4 wrap-anywhere" data-slot="edition-reference">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="me-auto text-lg font-semibold">{m.subject_compare_chapter_selection({}, o)}</h2>
        <Button type="button" data-selection-action variant="outline" className="ui-control-sm" onClick={edit}>
          {m.subject_compare_chapter_edit({}, o)}
        </Button>
        <Button type="button" variant="ghost" className="ui-control-sm" onClick={clear}>
          {m.subject_compare_chapter_clear({}, o)}
        </Button>
      </div>
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {sides.map((side, i) => {
          const { edition, point, points } = side;
          const current = active[i];
          const source = current && edition.source?.(current.row);
          return (
            <section className="flex min-w-0 flex-col gap-2 border-t pt-3 text-sm" key={edition.id}>
              {edition.heading}
              {points.length === 1 && current ? (
                <p className="py-2 font-medium">
                  <Caption entry={current} locale={locale} />
                </p>
              ) : (
                <RadioGroup
                  aria-label={edition.book?.label}
                  className="gap-0.5"
                  value={point.statement}
                  onValueChange={(value) => {
                    if (typeof value === 'string' && points.some((choice) => choice.statement === value))
                      update({ ...selection, current: { ...selection.current, [edition.id]: value } });
                  }}
                >
                  {points.map((p) => (
                    <Choice key={p.statement} {...side} point={p} />
                  ))}
                </RadioGroup>
              )}
              {current && (
                <div className="mt-auto flex flex-wrap items-center gap-3">
                  <a
                    href={current.href}
                    data-holder={edition.id}
                    data-placement={current.row.statement}
                    className={buttonVariants({
                      variant: 'outline',
                      className: 'ui-control h-auto max-w-full py-2 whitespace-normal',
                    })}
                    onClick={(event) => open(event, current)}
                  >
                    <BookOpen aria-hidden />
                    {m.subject_compare_chapter_open({}, o)}
                    <span className="sr-only">
                      {' '}
                      · {edition.book?.label} · <Caption entry={current} locale={locale} />
                    </span>
                  </a>
                  {source && (
                    <a
                      href={source}
                      data-holder={edition.id}
                      data-placement-source={current.row.statement}
                      className="ui-touch-target inline-flex items-center text-destination underline underline-offset-4"
                      onClick={(event) => open(event, current)}
                    >
                      {m.value_why({}, o)}
                      <span className="sr-only">
                        {' '}
                        · {edition.book?.label} · <Caption entry={current} locale={locale} />
                      </span>
                    </a>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t pt-3">
        {left &&
          right &&
          (left.row.id === right.row.id ? (
            <p role="status" className="text-sm font-medium">
              {m.subject_compare_chapter_same({}, o)}
            </p>
          ) : (
            <a
              data-compare-chapters
              href={comparisonHref(locale, { left: left.row.id, right: right.row.id })}
              onClick={(event) => open(event, left)}
              className={buttonVariants({ className: 'ui-control h-auto max-w-full py-2 whitespace-normal' })}
            >
              {m.subject_compare_chapter_compare({}, o)}
              <ArrowUpRight aria-hidden />
            </a>
          ))}
        <p className="max-w-prose text-sm text-muted-foreground">{m.subject_compare_chapter_reading({}, o)}</p>
      </div>
      {left && right && ready && context && context === editions[1]?.book?.context && (
        <details className="text-sm">
          <NativeDisclosureSummary className="w-fit font-medium">
            {planCopy[locale].plan} · {left.edition} / {right.edition}
          </NativeDisclosureSummary>
          <SaveReadingPlan
            context={context}
            viewer={viewer}
            locale={locale}
            title={left.edition + ' / ' + right.edition}
            stops={[left, right].map((item) => ({
              chapterId: item.row.id,
              statementId: item.row.statement,
              holderId: item.holder,
              label: item.edition,
            }))}
          />
        </details>
      )}
    </div>
  );
}
