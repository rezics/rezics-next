import { useState } from 'react';
import { ChartNoAxesColumn } from 'lucide-react';
import { pickText } from '@rezics/composition';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from '../paraglide/messages.js';
import { subjectHref } from '../subject/subject-href';
import { releaseDateText } from './release-search-date';
import { resultTitles } from './result-titles';
import { resultFactLabel, resultPreview } from './work-context/facts';
import type { ResultHit, ResultPresentation } from './results';

type Entry = { id: string; title: string; lang?: string; href: string; detail: string };
type Group = { key: string; label: string; entries: Entry[] };
type Presentation = ResultPresentation & { hits: readonly ResultHit[] };

function add(groups: Map<string, Group>, key: string, label: string, entry: Entry) {
  const existing = groups.get(key);
  if (!existing) groups.set(key, { key, label, entries: [entry] });
  else if (existing.entries.at(-1)?.id !== entry.id) existing.entries.push(entry);
}

function bySize(a: Group, b: Group) {
  return b.entries.length - a.entries.length;
}

/** Summarize the current result rows only. Never combine links by their translated names. */
export function analyzeResults({ hits, ...presentation }: Presentation) {
  const { hitTypes, locale, factDefinitions, subjectHrefFor } = presentation;
  const options = { locale: locale as never };
  const types = new Map<string, Group>();
  const dates = new Map<string, Group>();
  const links = new Map<string, Group>();
  const dated = new Map<string, number>();
  const dateLabels = new Map<string, string>();
  const entries = new Map<string, ResultHit>();
  for (const hit of hits) if (!entries.has(hit.id)) entries.set(hit.id, hit);
  const titles = resultTitles([...entries.values()], presentation);
  const years = new Intl.NumberFormat(locale, { useGrouping: false });

  for (const hit of entries.values()) {
    const label = pickText(hit.labels, locale);
    const title = label.text || m.subject_value_unlabelled({}, options);
    const type = pickText(Object.hasOwn(hitTypes, hit.type) ? (hitTypes[hit.type] ?? {}) : {}, locale);
    const comparison = titles.works.get(hit.id) ?? titles.editions.get(hit.id);
    const peers = titles.releasePeers.get(hit.id);
    const preview = comparison?.preview ?? resultPreview(hit, title, presentation);
    const recorded = preview.dateFact;
    const detail =
      comparison && titles.repeated.has(title)
        ? comparison.cue
        : (titles.releases.get(hit.id) ?? (recorded && releaseDateText(recorded.date, locale)));
    const target = { id: hit.id, label: title };
    const entry: Entry = {
      id: hit.id,
      title,
      ...(label.lang ? { lang: label.lang } : {}),
      href: subjectHrefFor?.(target) ?? subjectHref(target, locale).href,
      detail: [type.text || comparison?.target, detail, peers && shortenIdentifier(hit.id, peers)]
        .filter(Boolean)
        .join(' · '),
    };
    add(types, type.text ? hit.type : '', type.text || m.search_analysis_no_type({}, options), entry);
    if (recorded) {
      const key = JSON.stringify([recorded.property, recorded.date.year]);
      const property = resultFactLabel(recorded.property, factDefinitions, locale);
      dateLabels.set(recorded.property, property.text);
      dated.set(key, recorded.date.year);
      add(dates, key, [property.text, years.format(recorded.date.year)].filter(Boolean).join(' · '), entry);
    } else {
      add(dates, 'missing', m.search_analysis_no_date({}, options), entry);
    }
    for (const fact of preview.facts) {
      if (!fact.id || !fact.propertyLabel.text) continue;
      add(links, JSON.stringify([fact.property, fact.id]), fact.propertyLabel.text + ' · ' + fact.text, entry);
    }
  }

  // Suppress an ambiguous breakdown when the viewer lacks the names needed to interpret it.
  const names = new Set(dateLabels.values());
  if (dateLabels.size === 1) {
    for (const [key, year] of dated) dates.get(key)!.label = years.format(year);
  }
  const distinctDates =
    dateLabels.size === 1 || (dateLabels.size > 1 && !names.has('') && names.size === dateLabels.size);
  return {
    count: entries.size,
    types: [...types.values()].sort(bySize),
    dateLabel: dateLabels.size === 1 ? dateLabels.values().next().value : undefined,
    dates: distinctDates
      ? [...dates.values()].sort((a, b) => (dated.get(b.key) ?? -Infinity) - (dated.get(a.key) ?? -Infinity))
      : [],
    links: [...links.values()].filter((group) => group.entries.length > 1).sort(bySize),
  };
}

function Breakdown({
  title,
  groups,
  total,
  hint,
  format,
  locale,
}: {
  title: string;
  groups: Group[];
  total: number;
  hint?: string;
  format: Intl.NumberFormat;
  locale: string;
}) {
  if (!groups.length) return null;
  const options = { locale: locale as never };
  const row = (group: Group) => (
    <details key={group.key}>
      <NativeDisclosureSummary className="w-full min-h-11 gap-3 py-1.5 font-normal">
        <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1">
          <bdi>{group.label}</bdi>
          <span className="tabular-nums">{format.format(group.entries.length)}</span>
          <span aria-hidden className="col-span-2 h-1 rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-destination"
              style={{ width: (group.entries.length / total) * 100 + '%' }}
            />
          </span>
        </span>
      </NativeDisclosureSummary>
      <ul className="border-s ps-3">
        {group.entries.map((entry) => (
          <li key={entry.id}>
            <a
              data-analysis-entry
              href={entry.href}
              className="ui-touch-target flex flex-wrap items-center gap-x-2 rounded-sm py-1 wrap-anywhere"
            >
              <bdi lang={entry.lang} className="text-destination underline underline-offset-4">
                {entry.title}
              </bdi>
              {entry.detail && <span className="text-muted-foreground">{entry.detail}</span>}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
  const rest = groups.slice(5);
  return (
    <div className="min-w-0">
      <p className="mb-1 font-semibold">{title}</p>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      {groups.slice(0, 5).map(row)}
      {rest.length > 0 && (
        <details>
          <NativeDisclosureSummary
            className="min-h-10 py-1.5 text-destination"
            moreLabel={m.disclosure_show_more({}, options) + ' (' + format.format(rest.length) + ')'}
            lessLabel={m.disclosure_show_less({}, options)}
          />
          {rest.map(row)}
        </details>
      )}
    </div>
  );
}

function Summary(props: Presentation) {
  const options = { locale: props.locale as never };
  const { count, types, dates, dateLabel, links } = analyzeResults(props);
  const format = new Intl.NumberFormat(props.locale);
  const shared = { total: count, format, locale: props.locale };
  return (
    <div className="space-y-3">
      <p className="text-muted-foreground">{m.search_analysis_scope({ count: format.format(count) }, options)}</p>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {(types.length > 1 || !links.length) && (
          <Breakdown title={m.search_analysis_types({}, options)} groups={types} {...shared} />
        )}
        <Breakdown
          title={m.search_analysis_links({}, options)}
          hint={m.search_analysis_links_hint({}, options)}
          groups={links}
          {...shared}
        />
        <Breakdown
          title={[m.search_analysis_dates({}, options), dateLabel].filter(Boolean).join(' · ')}
          groups={dates}
          {...shared}
        />
      </div>
    </div>
  );
}

export function ResultAnalysis(props: Presentation) {
  const [expanded, setExpanded] = useState(false);
  const first = props.hits[0];
  if (!first || !props.hits.some((hit) => hit.id !== first.id)) return null;
  const options = { locale: props.locale as never };
  return (
    <NativeDisclosure
      data-search-analysis
      className="mb-1 border-b"
      onToggle={(event) => setExpanded(event.currentTarget.open)}
      label={
        <span className="inline-flex items-center gap-1.5">
          <ChartNoAxesColumn aria-hidden className="size-4" />
          {m.search_analysis({}, options)}
        </span>
      }
    >
      {expanded && <Summary {...props} />}
    </NativeDisclosure>
  );
}
