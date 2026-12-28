import { useState, useRef } from 'react';
import { ArrowLeft, Play } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { m } from '../paraglide/messages.js';
import { trialCopy } from './narrata-trial-copy';
import { choiceCopy } from './narrata-choice-copy';
import { auditCopy } from './narrata-audit-copy';
import { coverageCopy } from './narrata-coverage-copy';
import type { Coverage, Alternative, Outcome } from './narrata-coverage';
import { stepTitle } from './narrata-trial-view';

type Group = 'alternatives' | 'endings' | 'stops';
const pageSize = 6;
export function CoverageView({
  coverage,
  back,
  follow,
}: {
  coverage: Coverage;
  back: () => void;
  follow: (item: Alternative | Outcome) => void;
}) {
  const { book, first, tried, alternatives, endings, stops } = coverage;
  const { locale } = book.binding;
  const trial = trialCopy(locale);
  const copy = { ...coverageCopy(locale), stops: auditCopy(locale).stops };
  const choices = choiceCopy[locale];
  const [group, setGroup] = useState<Group>(alternatives.length ? 'alternatives' : stops.length ? 'stops' : 'endings');
  const [page, setPage] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = coverage[group];
  const start = (page - 1) * pageSize;
  const filters = (['alternatives', 'endings', 'stops'] as const).map((value) => ({
    value,
    label: copy[value] + ' · ' + coverage[value].length,
  }));
  function change(value: Group) {
    setGroup(value);
    setPage(1);
  }
  function goTo(next: number) {
    setPage(next);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  return (
    <section className="grid min-w-0 gap-3 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base">
          {trial.opening} · <strong>{book.title(first)}</strong>
        </h2>
        <Button type="button" variant="outline" className="ui-control" onClick={back}>
          <ArrowLeft aria-hidden />
          {m.atlas_reader_back({}, { locale })}
        </Button>
      </div>
      <div className="grid gap-1">
        {tried + alternatives.length > 0 && (
          <p className="font-medium tabular-nums">
            {copy.tried} · {tried}/{tried + alternatives.length}
          </p>
        )}
        {coverage.truncated && (
          <p role="status" className="font-semibold">
            {trial.incomplete}
          </p>
        )}
        <p className="text-muted-foreground">{copy.scope}</p>
        <NativeDisclosure label={copy.limit}>{trial.budget}</NativeDisclosure>
      </div>
      <ChoiceField className="md:hidden" value={group} items={filters} onValueChange={change} aria-label={copy.title} />
      <div className="hidden flex-wrap gap-2 md:flex">
        {filters.map(({ value, label }) => (
          <Button
            type="button"
            key={value}
            variant={group === value ? 'default' : 'outline'}
            className="ui-control"
            aria-pressed={group === value}
            onClick={() => change(value)}
          >
            {label}
          </Button>
        ))}
      </div>
      {!alternatives.length && <p>{copy.empty}</p>}
      {!rows.length && group !== 'alternatives' && <p role="status">{copy.noRoutes}</p>}
      {rows.length > pageSize && (
        <h3 ref={heading} tabIndex={-1} className="font-medium">
          {copy[group]} · {start + 1}–{Math.min(rows.length, start + pageSize)} / {rows.length}
        </h3>
      )}
      <ol aria-label={copy[group]} className="grid min-w-0 divide-y border-t">
        {rows.slice(start, start + pageSize).map((item, i) => {
          const step = 'answer' in item ? item.index : item.route.steps.length;
          const id = item.occurrenceId;
          const prefix = item.route.steps.slice(0, step);
          const last = prefix.at(-1);
          const trace = prefix.map((s) => coverage.numbered.get(s) ?? stepTitle(book, s));
          const answer = 'answer' in item ? item.answer : null;
          const action = answer ? (answer.single ? copy.try : copy.revisit) : trial.rerun;
          const title =
            'answer' in item
              ? book.option(id, item.answer.id)
              : item.reason
                ? trial[item.reason]
                : last?.transition === 'end'
                  ? copy.explicit
                  : last?.transition === 'return'
                    ? choices.return
                    : copy.implicit;
          const context = answer
            ? choices.option + ' ' + answer.number
            : 'recorded' in item && item.recorded
              ? item.reason
                ? trial.captured
                : copy.checked
              : copy.sample;
          return (
            <li
              key={group + (start + i)}
              className="grid min-w-0 items-center gap-x-5 gap-y-2 py-3 md:grid-cols-[minmax(0,1fr)_auto]"
            >
              <div className="grid min-w-0 gap-1">
                <p className="text-muted-foreground">
                  {book.title(id)} · {trial.step} {'answer' in item ? step + 1 : item.step} · {context}
                </p>
                <h3 className="font-semibold">{title}</h3>
                {trace.length <= 4 ? (
                  <p>{trace.join(' → ') || copy.here}</p>
                ) : (
                  <NativeDisclosure
                    label={
                      <span className="wrap-anywhere">
                        {trace.slice(0, 2).join(' → ')} → … → {trace.at(-1)}
                      </span>
                    }
                  >
                    <ol className="grid max-h-52 gap-1 overflow-y-auto">
                      {trace.map((label, index) => (
                        <li key={index}>
                          {index + 1}. {label}
                        </li>
                      ))}
                    </ol>
                  </NativeDisclosure>
                )}
              </div>
              <Button
                type="button"
                className="ui-control w-fit"
                variant="outline"
                aria-label={action + ' · ' + title + ' · ' + context + ' · ' + (start + i + 1)}
                onClick={() => follow(item)}
              >
                <Play aria-hidden />
                {action}
              </Button>
            </li>
          );
        })}
      </ol>
      <CataloguePageNavigation
        page={page}
        pages={Math.ceil(rows.length / pageSize)}
        onPageChange={goTo}
        labels={{
          navigation: copy[group],
          previous: m.search_window_previous({}, { locale }),
          next: m.search_window_next({}, { locale }),
          page: (n) => m.library_window_number({ page: n }, { locale }),
        }}
      />
    </section>
  );
}
