import { entityPickerDistinction } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { identityPeers, type ShortIdentifierProps } from '@rezics/ui/short-identifier';
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import { subjectHref } from '../../../subject/subject-href';
import type { ComparisonSearch } from './address';
import { ComparisonFinder } from './finder';
import { readEntry, type Match } from './lookup';
import type { ComparisonRecord } from './model';
import { useReadingSuspension } from './picker';

type Slot = { id: string; record?: ComparisonRecord | null; preview?: ShortIdentifierProps['preview'] };
type Props = {
  locale: string;
  search: ComparisonSearch;
  current: () => boolean;
  view: ReactNode;
  submit: (left: string, right: string) => void;
};

/** Keep only the two selected identities through suspension. Reacquire the overviews before reuse. */
function useSlot(id: string | undefined, locale: string, current: () => boolean) {
  const [slot, setSlot] = useState<Slot | undefined>(() => (id ? { id } : undefined));
  const controller = useRef<AbortController | undefined>(undefined);
  const input = useId();
  const focus = useRef(false);
  function change(next?: Match) {
    controller.current?.abort();
    focus.current = true;
    setSlot(
      next
        ? { id: next.id, ...(next.record && { record: next.record }), preview: entityPickerDistinction(next)?.preview }
        : undefined,
    );
  }
  const load = useEffectEvent(async (selected: string) => {
    if (!current()) return;
    const request = new AbortController();
    controller.current = request;
    const record = await readEntry(selected, locale, request.signal).catch(() => null);
    if (request.signal.aborted || !current()) return;
    setSlot((previous) =>
      previous?.id === selected ? { ...previous, record: record?.id === selected ? record : null } : previous,
    );
  });
  const [paused, setPaused] = useState(false);
  useReadingSuspension(
    () => {
      controller.current?.abort();
      setPaused(true);
      setSlot((previous) => previous && { id: previous.id });
    },
    () => setPaused(false),
  );
  const pending = !paused && slot && slot.record === undefined ? slot.id : undefined;
  useEffect(() => {
    if (pending) void load(pending);
    return () => controller.current?.abort();
  }, [pending]);
  useLayoutEffect(() => {
    if (!focus.current || pending || paused) return;
    focus.current = false;
    if (document.activeElement !== document.body) return;
    const target = document.getElementById(input);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }, [slot, paused, pending, input]);
  return { slot, change, input, paused, retry: () => setSlot(slot && { id: slot.id }) };
}

function Preview({ record }: { record: ComparisonRecord }) {
  return (
    <dl className="space-y-1 text-sm empty:hidden">
      {record.facts.map(({ label, value, statement }) => (
        <div key={statement} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
          <dt className="text-muted-foreground" lang={label.lang}>
            {label.text}
          </dt>
          <dd lang={value.lang}>
            <bdi>{value.text}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function ComparisonSetup({ locale, search, current, submit, view }: Props) {
  const o = { locale: locale as never };
  const left = useSlot(search.left, locale, current);
  const right = useSlot(search.right, locale, current);
  const first = left.slot?.record;
  const second = right.slot?.record;
  const equal = !!left.slot && left.slot.id === right.slot?.id;
  const peers = identityPeers(
    [first, second].flatMap((record) => (record ? [record] : [])),
    (entry) => entry.id,
    (entry) => [entry.title.text],
  );
  function field({ slot, input, change, retry, paused }: typeof left, side: 'left' | 'right') {
    const label = side === 'left' ? m.subject_compare_first({}, o) : m.subject_compare_second({}, o);
    const record = slot?.record;
    const title = record?.title.text || m.subject_value_unlabelled({}, o);
    return (
      <div className="min-w-0 space-y-2">
        {slot ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <h2 className="font-medium">{label}</h2>
              <Button
                type="button"
                className="ui-control-sm"
                variant="outline"
                aria-label={
                  side === 'left' ? m.subject_compare_change_first({}, o) : m.subject_compare_change_second({}, o)
                }
                onClick={() => change()}
              >
                {m.subject_compare_change({}, o)}
              </Button>
            </div>
            {record ? (
              <>
                <a
                  id={input}
                  target="_blank"
                  rel="noreferrer"
                  className="ui-touch-target inline-flex items-center font-semibold text-destination underline-offset-4 hover:underline focus-visible:underline"
                  href={subjectHref({ id: record.id, label: title }, locale).href}
                >
                  <bdi lang={record.title.lang}>{title}</bdi>
                  <span className="sr-only"> · {m.catalogue_context_new_tab({}, o)}</span>
                </a>
                <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                  <span lang={record.type.lang}>{record.type.text}</span>
                  {(peers.has(record.id) || slot.preview) && (
                    <ResourceIdentifier
                      label={m.draft_preview_subject_id({}, o)}
                      value={record.id}
                      peers={peers.get(record.id)}
                      preview={peers.has(record.id) ? undefined : slot.preview}
                      locale={locale}
                    />
                  )}
                </div>
                {equal && side === 'right' ? (
                  <p role="alert" className="text-sm text-destructive">
                    {m.subject_compare_equal({}, o)}
                  </p>
                ) : (
                  <Preview record={record} />
                )}
              </>
            ) : record === null ? (
              <>
                <p role="status">{m.subject_compare_unavailable({}, o)}</p>
                <Button type="button" id={input} className="ui-control" variant="outline" onClick={retry}>
                  {m.subject_section_retry({}, o)}
                </Button>
              </>
            ) : (
              <p role="status">{m.candidate_loading({}, o)}</p>
            )}
          </>
        ) : (
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor={input}>{label}</FieldLabel>
            <ComparisonFinder
              label={label}
              input={input}
              locale={locale}
              current={current}
              disabled={paused}
              choose={change}
            />
          </Field>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <p className="max-w-prose text-muted-foreground">{m.subject_compare_start({}, o)}</p>
      <div className="grid gap-x-6 gap-y-5 border-y py-4 sm:grid-cols-2">
        {field(left, 'left')}
        {field(right, 'right')}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {view}
        <Button
          type="button"
          className="ui-control"
          disabled={!first || !second || equal}
          onClick={() => {
            if (first && second && !equal && current()) submit(first.id, second.id);
          }}
        >
          {m.subject_compare_title({}, o)}
        </Button>
      </div>
    </div>
  );
}
