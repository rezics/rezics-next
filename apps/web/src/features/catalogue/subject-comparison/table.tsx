import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { identityPeers, type ShortIdentifierProps } from '@rezics/ui/short-identifier';
import { Fragment, useId, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import { subjectHref } from '../../../subject/subject-href';
import { contextHref } from '../../pages/context-navigation';
import { valueExplanationHref, type ValueAddress, type ValueRead } from '../value-explanation';
import { ValueExplanationSession } from '../value-explanation-session';
import type { ComparisonView } from './address';
import { compareRecords, type ComparisonRecord, type Fact, type Pair } from './model';

type Visit = { address: ValueAddress; title: string };
export type Evidence = ComponentType<Visit & { locale: string }>;
type Props = {
  pair: Pair;
  locale: string;
  context: string;
  realm?: string | undefined;
  returning: boolean;
  preview: ShortIdentifierProps['preview'];
  remember: (address: ValueAddress) => void;
  refresh: (address: ValueAddress) => void;
  view?: ComparisonView;
  tools?: ReactNode;
  change?: (side: keyof Pair) => ReactNode;
  evidence?: Evidence | undefined;
};
const episode: ValueRead = { kind: 'unavailable' };
const LiveEvidence: Evidence = ({ address, locale }) => (
  <ValueExplanationSession id={address.id} address={address} locale={locale} episode={episode} embedded />
);
const link =
  'ui-touch-target inline-flex max-w-full items-center text-destination underline-offset-4 hover:underline focus-visible:underline';

export function ComparisonTable({
  pair,
  locale,
  context,
  realm,
  returning,
  preview,
  remember,
  refresh,
  view = 'all',
  tools,
  change,
  evidence: Inspection = LiveEvidence,
}: Props) {
  const o = { locale: locale as never };
  const [sources, showSources] = useState(returning);
  const [visit, inspect] = useState<Visit>();
  const groups = compareRecords(pair);
  const { shared, different, single } = groups;
  const visible = view === 'all' ? pair.left.facts.length + pair.right.facts.length > 0 : groups[view].length > 0;
  const table = useId();
  const header = useRef<HTMLTableSectionElement>(null);
  useLayoutEffect(() => {
    const element = header.current;
    const tabs = element?.closest('[data-slot="tabs"]')?.querySelector<HTMLElement>(':scope > [data-slot="view-tabs"]');
    if (!element) return;
    const place = () => {
      if (tabs) element.style.top = `calc(var(--shell-header-height, 0px) + ${tabs.offsetHeight}px)`;
      // Edition titles can differ only in their last word. Let long headings scroll away intact.
      element.style.position = element.offsetHeight > window.innerHeight / 4 ? 'static' : '';
    };
    const observer = new ResizeObserver(place);
    if (tabs) observer.observe(tabs);
    observer.observe(element);
    window.addEventListener('resize', place);
    place();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
    };
  }, []);
  const title = (record: ComparisonRecord) => record.title.text || m.subject_value_unlabelled({}, o);
  const records = [pair.left, pair.right];
  const identities = records.flatMap((record) => [
    { id: record.id, text: title(record) },
    ...record.facts.flatMap(({ value }) => (value.target ? [{ id: value.target, text: value.text }] : [])),
  ]);
  const peers = identityPeers(
    identities,
    (item) => item.id,
    (item) => [item.text],
  );
  function entry(id: string, label: string, lang?: string, type?: ComparisonRecord['type'], action?: ReactNode) {
    const ids = peers.get(id);
    const chosen = !ids && preview?.value === id ? preview : undefined;
    return (
      <span className="flex min-w-0 flex-wrap items-center gap-x-2">
        <a
          className={type ? link + ' w-full' : link}
          target="_blank"
          rel="noreferrer"
          href={contextHref(subjectHref({ id, label }, locale).href, realm)}
        >
          <bdi lang={lang}>{label}</bdi>
          <span className="sr-only"> · {m.catalogue_context_new_tab({}, o)}</span>
        </a>
        {type?.text && (
          <span
            lang={type.lang}
            className="ui-touch-target inline-flex items-center text-sm font-normal text-muted-foreground"
          >
            {type.text}
          </span>
        )}
        {action}
        {(ids || chosen) && (
          <ResourceIdentifier
            label={m.draft_preview_subject_id({}, o)}
            locale={locale}
            value={id}
            peers={ids}
            preview={chosen}
          />
        )}
      </span>
    );
  }
  function cell(record: ComparisonRecord, facts: Fact[], headers: string, label: boolean) {
    const first = facts[0]?.value;
    const target =
      first?.target && facts.every(({ value }) => value.target === first.target && value.text === first.text)
        ? first.target
        : undefined;
    return (
      <td headers={table + '-' + record.id + ' ' + headers} className="align-top pb-2 odd:pe-3 even:ps-3">
        {!facts.length && <span className="text-sm text-muted-foreground">{m.subject_compare_missing({}, o)}</span>}
        {first && target && entry(target, first.text, first.lang)}
        {facts.map((fact) => {
          const { value, property, statement } = fact;
          const address = { id: record.id, property, statement, context, ...(realm ? { realm } : {}) };
          return (
            <div key={statement} className="flex min-w-0 flex-col items-start first:pt-0 pt-2">
              {label && (
                <p lang={fact.label.lang} className="text-sm text-muted-foreground">
                  {fact.label.text}
                </p>
              )}
              {!target &&
                (value.target ? (
                  entry(value.target, value.text, value.lang)
                ) : (
                  <bdi className="block" lang={value.lang}>
                    {value.text}
                  </bdi>
                ))}
              {value.language && <span className="text-sm text-muted-foreground">{value.language}</span>}
              {fact.notes.map((note, i) => (
                <p key={i} className="text-sm text-muted-foreground">
                  {note}
                </p>
              ))}
              {sources && (
                <a
                  className={link + ' text-sm'}
                  href={valueExplanationHref({ ...address, title: title(record) }, locale)}
                  data-comparison-statement={record.id + '.' + statement}
                  data-comparison-property={property}
                  aria-haspopup="dialog"
                  onClick={(event) => {
                    if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
                    event.preventDefault();
                    remember(address);
                    inspect({ address, title: title(record) });
                  }}
                >
                  {m.value_why({}, o)}
                  <span className="sr-only">
                    {' '}
                    · {title(record)} · {fact.label.text} · {value.text}
                  </span>
                </a>
              )}
            </div>
          );
        })}
      </td>
    );
  }
  function group(name: keyof typeof groups, heading: string, rows: typeof shared) {
    if (!rows.length || (view !== 'all' && view !== name)) return null;
    const section = table + name;
    return (
      <tbody>
        <tr>
          <th
            id={section}
            className={view === 'all' ? 'pt-4 pb-2 font-semibold' : 'sr-only'}
            colSpan={2}
            scope="rowgroup"
          >
            {heading}
          </th>
        </tr>
        {rows.map((row) => {
          const first = row.left[0] ?? row.right[0]!;
          const field = section + '-' + (row.left.length ? 'l' : 'r') + first.statement;
          const common = [...row.left, ...row.right].every(
            (fact) => fact.property === first.property && fact.label.text === first.label.text,
          );
          const headers = common ? section + ' ' + field : section;
          return (
            <Fragment key={row.key}>
              {common && (
                <tr className="border-t border-border">
                  <th
                    id={field}
                    lang={first.label.lang}
                    colSpan={2}
                    className="pt-2 text-sm font-normal text-muted-foreground"
                  >
                    {first.label.text}
                  </th>
                </tr>
              )}
              <tr className={common ? '' : 'border-t border-border [&_td]:pt-2'}>
                {cell(pair.left, row.left, headers, !common)}
                {cell(pair.right, row.right, headers, !common)}
              </tr>
            </Fragment>
          );
        })}
      </tbody>
    );
  }
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {change ? (
          <div className="basis-full text-sm">
            <p className="text-muted-foreground">{m.subject_compare_scope({}, o)}</p>
            <details>
              <NativeDisclosureSummary className="cursor-pointer font-medium">
                {m.subject_compare_basis({}, o)}
              </NativeDisclosureSummary>
              <p className="max-w-prose py-2 text-muted-foreground">{m.subject_compare_method({}, o)}</p>
            </details>
          </div>
        ) : (
          <p className="min-w-48 flex-1 text-sm text-muted-foreground">{m.subject_compare_scope({}, o)}</p>
        )}
        {tools}
        {visible && (
          <Button
            type="button"
            className="ui-control-sm"
            variant="outline"
            aria-expanded={sources}
            aria-controls={table}
            onClick={() => showSources(!sources)}
          >
            {sources ? m.screen_episode_reader_hide_evidence({}, o) : m.screen_episode_reader_inspect({}, o)}
          </Button>
        )}
      </div>
      <table
        id={table}
        className="w-full table-fixed text-start wrap-anywhere [&_th]:text-start [&_a]:scroll-mb-[calc(var(--bottom-nav-height,0px)+1rem)] [&_a]:scroll-mt-[calc(var(--shell-header-height,0px)+12rem)]"
      >
        <caption className="sr-only">{m.subject_compare_title({}, o)}</caption>
        <thead
          ref={header}
          className="[@media(min-height:32rem)]:sticky top-[var(--shell-header-height,0px)] z-10 border-b border-border bg-background"
        >
          <tr>
            {records.map((record, index) => (
              <th
                key={record.id}
                id={table + '-' + record.id}
                scope="col"
                className="py-2 align-top font-semibold odd:pe-3 even:ps-3"
              >
                {entry(record.id, title(record), record.title.lang, record.type, change?.(index ? 'right' : 'left'))}
              </th>
            ))}
          </tr>
        </thead>
        {group('shared', m.subject_compare_shared({}, o), shared)}
        {group('different', m.subject_compare_different({}, o), different)}
        {group('single', m.subject_compare_single({}, o), single)}
      </table>
      {!visible && (
        <p role="status">{view === 'all' ? m.subject_compare_empty({}, o) : m.subject_compare_view_empty({}, o)}</p>
      )}
      {visit && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) refresh(visit.address);
          }}
        >
          <DialogContent
            showCloseButton={false}
            finalFocus={false}
            className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)] sm:max-w-2xl"
          >
            <DialogHeader>
              <DialogClose render={<Button type="button" variant="outline" className="ui-control w-fit" />}>
                {m.subject_compare_return({}, o)}
              </DialogClose>
              <DialogTitle className="line-clamp-3 wrap-anywhere">{visit.title}</DialogTitle>
            </DialogHeader>
            <div className="min-w-0 overflow-y-auto">
              <Inspection {...visit} locale={locale} />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
