import { Button } from '@rezics/ui/shadcn/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@rezics/ui/shadcn/table';
import { ChevronDown } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { PageLink } from '../pages/shared';
import { citationCoverage, type CoveredValue } from './source-coverage';
import { SourceFactValue } from './source-value';
import { type bibliographyIndex, referencePresentation } from './subject-bibliography';
import type { SourcesPageData } from './subject-sources';

const countClass =
  'p-1 text-center whitespace-normal @max-lg/reader:flex @max-lg/reader:items-center @max-lg/reader:justify-center';

type Props = {
  page: SourcesPageData;
  visit: object;
  locale: Locale;
  link: PageLink;
  index: ReturnType<typeof bibliographyIndex>;
  onInspect: (value: CoveredValue, triggerId: string) => void;
};

export function SubjectSourcesCoverage({ page, visit, locale, link, index, onInspect }: Props) {
  const prefix = useId();
  const o = { locale };
  const number = new Intl.NumberFormat(locale).format;
  const reading = { locale, link, related: page.related };
  const coverage = useMemo(() => citationCoverage(page.fields, index.numbers), [page.fields, index.numbers]);
  const { entries, uncited, total, limited } = coverage;
  const [expanded, setExpanded] = useState<{ visit: object; group: number; only: boolean }>();
  const selected = expanded?.visit === visit ? expanded : undefined;
  if (!total) return <p role="status">{m.sources_coverage_unavailable({}, o)}</p>;
  function values(rows: CoveredValue[], group: number) {
    return (
      <ul id={prefix + '-values'} className="min-w-0 divide-y divide-border border-s-2 border-border ps-3">
        {rows.map((value) => {
          const { field, fact, references } = value;
          const id = `${prefix}-${group}-${value.fieldIndex}-${value.factIndex}`;
          return (
            <li key={id} className="flex min-w-0 scroll-mt-32 scroll-mb-24 flex-wrap items-center gap-x-4 py-1">
              <div id={id} className="min-w-0 grow basis-44">
                <bdi lang={field.label.lang} className="me-2 font-medium">
                  {field.label.text || m.subject_value_unlabelled({}, o)}
                </bdi>
                <bdi>
                  <SourceFactValue fact={fact} {...reading} />
                </bdi>
                {references.map((ref) => (
                  <bdi key={ref} className="ms-1 text-muted-foreground">
                    [{number(ref)}]
                  </bdi>
                ))}
              </div>
              <Button
                id={id + '-inspect'}
                type="button"
                variant="link"
                aria-describedby={id}
                className="ui-control scroll-mt-56 scroll-mb-24 px-0"
                onClick={(event) => onInspect(value, event.currentTarget.id)}
              >
                {m.sources_view_fact({}, o)}
              </Button>
            </li>
          );
        })}
      </ul>
    );
  }
  function toggle(group: number, count: number, label: string, all?: number) {
    const only = all !== undefined;
    const open = selected?.group === group && selected.only === only;
    const text = (
      <span className="min-w-0 text-balance">
        <span className={group ? '@lg/reader:sr-only' : undefined}>{label} · </span>
        {number(count)}
      </span>
    );
    if (count === 0 || count === all) return <span className="text-muted-foreground">{text}</span>;
    return (
      <Button
        type="button"
        variant="ghost"
        className="ui-control scroll-mt-28 scroll-mb-24 gap-1 px-2 tabular-nums"
        aria-label={label + ' · ' + number(count)}
        aria-controls={open ? prefix + '-values' : undefined}
        aria-describedby={group ? prefix + '-ref-' + group : undefined}
        aria-expanded={open}
        onClick={(event) => {
          const doc = event.currentTarget.ownerDocument;
          flushSync(() => setExpanded(open ? undefined : { visit, group, only }));
          if (!open) doc.getElementById(prefix + '-values')?.firstElementChild?.scrollIntoView?.({ block: 'nearest' });
        }}
      >
        {text}
        <ChevronDown aria-hidden="true" className={open ? 'rotate-180' : ''} />
      </Button>
    );
  }
  const valuesLabel = m.sources_coverage_values({}, o);
  const onlyLabel = m.sources_coverage_only({}, o);
  return (
    <>
      <h2 className="text-xl font-semibold text-balance">
        {m.sources_coverage_cited({ cited: number(total - uncited.length), total: number(total) }, o)}
      </h2>
      {limited && <p role="status">{m.sources_coverage_limit({}, o)}</p>}
      {uncited.length > 0 && (
        <div>
          {toggle(0, uncited.length, m.wikievidence_none({}, o))}
          {selected?.group === 0 && values(uncited, 0)}
        </div>
      )}
      {entries.length > 0 && (
        <>
          <Table
            className="table-fixed text-start tabular-nums @max-lg/reader:block"
            aria-label={m.sources_references({}, o)}
            aria-describedby={prefix + '-scope'}
          >
            <TableHeader className="@max-lg/reader:sr-only">
              <TableRow>
                <TableHead scope="col" className="ps-1 text-start whitespace-normal">
                  {m.sources_references({}, o)}
                </TableHead>
                <TableHead scope="col" className="w-[20%] text-center whitespace-normal">
                  {valuesLabel}
                </TableHead>
                <TableHead scope="col" className="w-[24%] text-center whitespace-normal">
                  {onlyLabel}
                </TableHead>
              </TableRow>
            </TableHeader>
            {entries.map((entry) => (
              <TableBody key={entry.number} className="border-b border-border @max-lg/reader:block">
                <TableRow className="@max-lg/reader:grid @max-lg/reader:grid-cols-2">
                  <TableHead
                    id={prefix + '-ref-' + entry.number}
                    scope="row"
                    className="col-span-2 h-auto px-1 py-2 text-start font-normal whitespace-normal @max-lg/reader:pb-0"
                  >
                    <div className="flex min-w-0 items-baseline gap-2">
                      <bdi className="shrink-0">[{number(entry.number)}]</bdi>
                      {referencePresentation(index.rows[entry.number - 1]!.parts, reading).heading}
                    </div>
                  </TableHead>
                  <TableCell className={countClass}>{toggle(entry.number, entry.values.length, valuesLabel)}</TableCell>
                  <TableCell className={countClass}>
                    {toggle(entry.number, entry.only, onlyLabel, entry.values.length)}
                  </TableCell>
                </TableRow>
                {selected?.group === entry.number && (
                  <TableRow className="@max-lg/reader:block">
                    <TableCell colSpan={3} className="px-1 py-2 whitespace-normal @max-lg/reader:block">
                      {values(
                        selected.only ? entry.values.filter((row) => row.references.length === 1) : entry.values,
                        entry.number,
                      )}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            ))}
          </Table>
          <p id={prefix + '-scope'} className="text-muted-foreground">
            {m.sources_coverage_scope({}, o)}
          </p>
        </>
      )}
    </>
  );
}
