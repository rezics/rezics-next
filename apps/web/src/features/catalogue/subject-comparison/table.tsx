import { Check } from 'lucide-react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from '@rezics/ui/shadcn/dialog';
import type { ShortIdentifierProps } from '@rezics/ui/short-identifier';
import { Fragment, useId, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import { subjectHref } from '../../../subject/subject-href';
import { contextHref } from '../../pages/context-navigation';
import type { ValueAddress } from '../value-address';
import type { ValueRead } from '../value-explanation';
import { ValueExplanationSession } from '../value-explanation-session';
import type { ComparisonRecord, Fact, Pair } from './model';
import { commonField, comparisonPresentation, type Presentation, type Section } from './presentation';

type Visit = { address: ValueAddress; title: string };
export type Evidence = ComponentType<Visit & { locale: string }>;
type Props = {
  returning: boolean;
  preview: ShortIdentifierProps['preview'];
  remember: (address: ValueAddress) => void;
  refresh: (address: ValueAddress) => void;
  tools?: ReactNode;
  change?: (side: keyof Pair) => ReactNode;
  evidence?: Evidence | undefined;
} & ({ presentation: Presentation } | { pair: Pair; locale: string; context: string; realm?: string | undefined });
const episode: ValueRead = { kind: 'unavailable' };
const LiveEvidence: Evidence = ({ address, locale }) => (
  <ValueExplanationSession id={address.id} address={address} locale={locale} episode={episode} embedded />
);
const link =
  'ui-touch-target inline-flex max-w-full items-center text-destination underline-offset-4 hover:underline focus-visible:underline';

export function ComparisonTable(props: Props) {
  const { returning, preview, remember, refresh, tools, change, evidence: Inspection = LiveEvidence } = props;
  const presentation =
    'presentation' in props
      ? props.presentation
      : comparisonPresentation(props.pair, props.locale, 'all', props.context, props.realm);
  const { locale, realm, sections, records, title, peers, view, explanation } = presentation;
  const o = { locale: locale as never };
  const [sources, showSources] = useState(returning);
  const [visit, inspect] = useState<Visit>();
  const visible = sections.length > 0;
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
  function cell(record: ComparisonRecord, facts: Fact[], headers: string, label: boolean, wanted?: string) {
    const first = facts[0]?.value;
    const target =
      first?.target && facts.every(({ value }) => value.target === first.target && value.text === first.text)
        ? first.target
        : undefined;
    return (
      <td headers={table + '-' + record.id + ' ' + headers} className="align-top pb-2 odd:pe-3 even:ps-3">
        {!facts.length && <span className="text-sm text-muted-foreground">{presentation.missing}</span>}
        {first && target && entry(target, first.text, first.lang)}
        {facts.map((fact) => {
          const { value, property, statement } = fact;
          const source = sources && explanation(record, fact);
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
              {value.key === wanted && (
                <span className="inline-flex items-center gap-1 text-sm font-medium text-foreground">
                  <Check className="size-4" aria-hidden />
                  {presentation.matched}
                </span>
              )}
              {value.language && <span className="text-sm text-muted-foreground">{value.language}</span>}
              {fact.notes.map((note, i) => (
                <p key={i} className="text-sm text-muted-foreground">
                  {note}
                </p>
              ))}
              {source && (
                <a
                  className={link + ' text-sm'}
                  href={source.href}
                  data-comparison-statement={record.id + '.' + statement}
                  data-comparison-property={property}
                  aria-haspopup="dialog"
                  onClick={(event) => {
                    if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
                    event.preventDefault();
                    remember(source.address);
                    inspect({ address: source.address, title: title(record) });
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
  function group({ name, heading, rows }: Section) {
    const section = table + name;
    return (
      <tbody key={name}>
        <tr>
          <th
            id={section}
            className={view === 'all' && !presentation.needs ? 'pt-4 pb-2 font-semibold' : 'sr-only'}
            colSpan={2}
            scope="rowgroup"
          >
            {heading}
          </th>
        </tr>
        {rows.map((row) => {
          const field =
            section +
            '-' +
            (row.requirement ? row.key : row.left[0] ? 'l' + row.left[0].statement : 'r' + row.right[0]!.statement);
          const common = commonField(row);
          const headers = common ? section + ' ' + field : section;
          return (
            <Fragment key={row.key}>
              {common && (
                <tr className="border-t border-border">
                  <th
                    id={field}
                    lang={common.lang}
                    colSpan={2}
                    className="pt-2 text-sm font-normal text-muted-foreground"
                  >
                    {common.text}
                    {row.requirement?.wanted && (
                      <bdi className="ms-2 font-semibold text-foreground">{row.requirement.wanted}</bdi>
                    )}
                  </th>
                </tr>
              )}
              <tr className={common ? '' : 'border-t border-border [&_td]:pt-2'}>
                {cell(records[0], row.left, headers, !common, row.requirement?.key)}
                {cell(records[1], row.right, headers, !common, row.requirement?.key)}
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
            {presentation.softwareHint && (
              <p className="max-w-prose text-muted-foreground">{presentation.softwareHint}</p>
            )}
            {presentation.needs ? (
              presentation.method && <p className="max-w-prose">{presentation.method}</p>
            ) : (
              <details>
                <NativeDisclosureSummary className="cursor-pointer font-medium">
                  {m.subject_compare_basis({}, o)}
                </NativeDisclosureSummary>
                <p className="max-w-prose py-2 text-muted-foreground">{presentation.method}</p>
              </details>
            )}
          </div>
        ) : (
          <p className="min-w-48 flex-1 text-sm text-muted-foreground">{m.subject_compare_scope({}, o)}</p>
        )}
        {tools}
        {visible && (
          <Button
            type="button"
            className="ui-control-sm"
            variant={sources ? 'secondary' : 'outline'}
            aria-pressed={sources}
            aria-controls={table}
            onClick={() => showSources(!sources)}
          >
            {m.screen_episode_reader_inspect({}, o)}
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
                {presentation.summary[index] && (
                  <p className="mt-1 text-sm font-medium">{presentation.summary[index]}</p>
                )}
              </th>
            ))}
          </tr>
        </thead>
        {sections.map(group)}
      </table>
      {!visible && <p role="status">{presentation.empty}</p>}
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
