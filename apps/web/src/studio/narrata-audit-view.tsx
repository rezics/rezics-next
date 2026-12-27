import { useRef, useState } from 'react';
import { ChevronRight, Eye, EyeOff, Play } from 'lucide-react';
import type { TrialAddress, TrialRoute } from '@rezics/narrata';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import type { DraftAudit, Findings } from './narrata-audit';
import { auditCopy } from './narrata-audit-copy';
import { choiceCopy } from './narrata-choice-copy';
import { ruleLabel, ruleText } from './narrata-rule-text';
import { trialCopy } from './narrata-trial-copy';
import { rememberedOption } from './narrata-trial-view';

type Props = {
  audit: DraftAudit;
  busy: boolean;
  advance: (all: boolean) => void;
  jump: (from: HTMLElement, address: TrialAddress & { reason?: 'missing' }, route?: TrialRoute) => void;
  replay: (from: HTMLElement, route: TrialRoute) => void;
  inspect: () => void;
};

const pageSize = 6;

function Review({ audit, jump, replay }: Props) {
  const { book, result } = audit;
  const { locale } = book.binding;
  const copy = { ...trialCopy(locale), ...auditCopy(locale) };
  const [reveal, setReveal] = useState(false);
  const [filter, setFilter] = useState<keyof Findings>();
  const [page, setPage] = useState(1);
  const review = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  if (!result) return null;
  const { groups, sampled, finished, tried, options, truncated, incomplete } = result;
  const categories = (Object.keys(groups) as (keyof Findings)[]).filter((k) => groups[k].length);
  const active = filter ?? categories[0];
  const rows = active ? groups[active] : [];
  const start = (page - 1) * pageSize;
  const filters = categories.map((value) => ({ value, label: copy[value] + ' · ' + groups[value].length }));
  function select(value: keyof Findings) {
    setFilter(value);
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
    <>
      <div role="status" className="grid gap-1">
        {incomplete && <p className="font-medium">{copy.partial}</p>}
        <p>
          {copy.finished} · {finished}/{sampled}
          {options > 0 && ' · ' + copy.coverage + ' · ' + tried + '/' + options}
        </p>
        {truncated && <p className="font-medium">{copy.incomplete}</p>}
        <p className="text-muted-foreground">{copy.limits}</p>
        {!active && !incomplete && !truncated && <p className="pt-2 font-medium">{copy.empty}</p>}
      </div>
      {active && (
        <div ref={review} className="grid min-w-0 gap-3 border-t pt-3">
          {reveal && (
            <ChoiceField
              wrap
              className="md:hidden"
              value={active}
              items={filters}
              onValueChange={select}
              aria-label={m.library_filtered_status_predicate({}, { locale })}
            />
          )}
          <div className={reveal ? 'hidden flex-wrap items-center gap-2 md:flex' : 'flex flex-wrap items-center gap-2'}>
            {filters.map(({ value: group, label }) => {
              return reveal ? (
                <Button
                  key={group}
                  type="button"
                  variant={group === active ? 'default' : 'outline'}
                  aria-pressed={group === active}
                  className="ui-control"
                  onClick={() => select(group)}
                >
                  {label}
                </Button>
              ) : (
                <span key={group} className="me-3 font-medium">
                  {label}
                </span>
              );
            })}
          </div>
          <Button
            type="button"
            className="ui-control w-fit"
            variant="outline"
            aria-expanded={reveal}
            onClick={() => {
              setReveal(!reveal);
              if (!reveal) requestAnimationFrame(() => review.current?.scrollIntoView({ block: 'start' }));
            }}
          >
            {reveal ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            {reveal ? copy.hide : copy.reveal}
          </Button>
          {reveal && (
            <div className="grid min-w-0 gap-2">
              {rows.length > pageSize && (
                <h3 ref={heading} tabIndex={-1} className="text-base font-semibold">
                  {copy[active]} · {start + 1}–{Math.min(start + pageSize, rows.length)} / {rows.length}
                </h3>
              )}
              {rows
                .slice(start, start + pageSize)
                .some((item) => item.route && item.address.occurrenceId === book.local.occurrenceId) && (
                <p className="text-muted-foreground">{copy.keep}</p>
              )}
              <ol aria-label={copy[active]} className="grid min-w-0 divide-y" start={start + 1}>
                {rows.slice(start, start + pageSize).map(({ address, reason, kind, route, condition }, i) => {
                  const { occurrenceId: id, optionId, choicePointId } = address;
                  const row = book.directory.get(id);
                  const point = audit.graph.get(id)?.findIndex((item) => item.address.choicePointId === choicePointId);
                  const title = (row ? row.number + '. ' : '') + book.title(id);
                  const label = optionId ? book.option(id, optionId) : '';
                  const canOpen = !!address.markerId || audit.graph.has(id);
                  const description =
                    condition &&
                    (condition.rule.key.startsWith('picked:')
                      ? rememberedOption(book, condition.rule.key, id)
                      : condition.rule.key);
                  const local = id === book.local.occurrenceId;
                  return (
                    <li
                      key={active + (start + i)}
                      className="grid min-w-0 items-center gap-x-4 gap-y-1 py-3 md:grid-cols-[1fr_auto]"
                    >
                      <div className="grid min-w-0 gap-1">
                        <p className="text-muted-foreground">
                          {title}
                          {point !== undefined &&
                            point >= 0 &&
                            choicePointId &&
                            ' · ' + choiceCopy[locale].title + ' ' + (point + 1)}
                        </p>
                        {label && <p className="font-semibold">{label}</p>}
                        <p>{copy[kind]}</p>
                        {condition && (
                          <p>
                            {ruleLabel(locale, address.ruleGroup!)} ·{' '}
                            {ruleText(condition.rule, description + ' (' + condition.actual + ')')}
                          </p>
                        )}
                      </div>
                      {canOpen && (
                        <div className="flex flex-wrap items-center gap-2 md:justify-end">
                          {route && (
                            <Button
                              type="button"
                              variant="outline"
                              className="ui-control"
                              onClick={(event) => replay(event.currentTarget, route)}
                            >
                              <Play aria-hidden />
                              {copy.replayTo}
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="secondary"
                            className="ui-control"
                            onClick={(event) =>
                              jump(event.currentTarget, { ...address, ...(reason && { reason }) }, route)
                            }
                          >
                            {local && choicePointId ? choiceCopy[locale].edit : copy.source}
                            <ChevronRight aria-hidden />
                          </Button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
              <CataloguePageNavigation
                page={page}
                pages={Math.ceil(rows.length / pageSize)}
                onPageChange={goTo}
                labels={{
                  navigation: copy[active],
                  previous: m.search_window_previous({}, { locale }),
                  next: m.search_window_next({}, { locale }),
                  page: (n) => m.library_window_number({ page: n }, { locale }),
                }}
              />
            </div>
          )}
        </div>
      )}
    </>
  );
}

export function AuditView(props: Props) {
  const { audit, busy, advance, inspect } = props;
  const { book, first, checked, result } = audit;
  const copy = { ...trialCopy(book.binding.locale), ...auditCopy(book.binding.locale) };
  return (
    <section className="grid min-w-0 gap-3 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base">
          {copy.opening} · <strong>{book.title(first)}</strong>
        </h2>
        <Button type="button" variant="outline" className="ui-control" onClick={inspect}>
          {copy.openInspector}
        </Button>
      </div>
      <p role="status" className="font-medium tabular-nums">
        {copy.checked} · {checked}/{book.directory.size}
        {book.more && '+'}
      </p>
      {result ? (
        <Review {...props} />
      ) : (
        <>
          <p className="text-muted-foreground">{copy.pending}</p>
          {!busy && (
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="ui-control" onClick={() => advance(true)}>
                {copy.all}
              </Button>
              <Button type="button" variant="outline" className="ui-control" onClick={() => advance(false)}>
                {copy.more}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
