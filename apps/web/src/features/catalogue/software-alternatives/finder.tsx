import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Search } from 'lucide-react';
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import { readWithin } from '../../../kernel/read-deadline';
import { m } from '../../../paraglide/messages.js';
import { isWithinGlobalSearchQueryLimit } from '../../../search/query-text-limit';
import { searchReadTimeout } from '../../../search/search-read-timeout';
import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../../../search/visited-pages';
import { csrfHeaders } from '../../../session/browser-state';
import type { SoftwareDestination } from '../software-releases/model';
import { useReadingSuspension } from '../subject-comparison/picker';
import { Review } from './review';
import { searchReleases, type Results } from './search';

export type Needs = { text: string; store: string; system: string; license: string };
type Props = {
  id: string;
  locale: string;
  current: () => boolean;
  stores: SoftwareDestination[];
  licenseLabel: string;
};
type Visit = { needs: Needs; cursor: string | undefined; trail: PageTrail };
type Read = Results | { state: 'failed' | 'restart' };
const initial = { text: '', store: '', system: '', license: '' };

function options(stores: SoftwareDestination[]) {
  const items = [...new Map(stores.map((store) => [store.id, store])).values()];
  const peers = identityPeers(
    items,
    (item) => item.id,
    (item) => [item.label],
  );
  return items.map(({ id, label }) => ({
    value: id,
    label: peers.has(id) ? label + ' · ' + shortenIdentifier(id, peers.get(id)) : label,
  }));
}

function Criteria({
  locale,
  stores,
  licenseLabel,
  needs,
  apply,
  cancel,
}: Props & {
  needs: Needs;
  apply: (needs: Needs) => void;
  cancel?: (() => void) | undefined;
}) {
  const o = { locale: locale as never };
  const name = useId();
  const [draft, edit] = useState(needs);
  const valid = isWithinGlobalSearchQueryLimit(draft.text);
  const field = (key: 'text' | 'system' | 'license', label: string, placeholder: string) => (
    <Field className="gap-1.5">
      <FieldLabel htmlFor={name + key}>{label}</FieldLabel>
      <Input
        id={name + key}
        placeholder={placeholder}
        autoComplete="off"
        value={draft[key]}
        maxLength={key === 'text' ? 512 : 128}
        aria-invalid={key === 'text' && !valid}
        onChange={(event) => edit({ ...draft, [key]: event.target.value })}
      />
    </Field>
  );
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid)
          apply({ ...draft, text: draft.text.trim(), system: draft.system.trim(), license: draft.license.trim() });
      }}
    >
      {field('text', m.software_alt_task({}, o), m.software_alt_example({}, o))}
      {!valid && <p role="alert">{m.search_query_limit_error({}, o)}</p>}
      {stores.length > 0 && (
        <Field className="gap-1.5">
          <FieldLabel htmlFor={name}>{m.software_alt_store({}, o)}</FieldLabel>
          <ChoiceField
            id={name}
            wrap
            items={[{ value: '', label: m.software_alt_any({}, o) }, ...options(stores)]}
            value={draft.store}
            onValueChange={(store) => edit({ ...draft, store })}
          />
        </Field>
      )}
      <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
        {field('system', m.software_alt_system({}, o), 'Linux')}
        {field('license', licenseLabel, 'MIT')}
        <p className="text-muted-foreground sm:col-span-2">{m.software_alt_local({}, o)}</p>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {cancel && (
          <Button type="button" className="ui-control" variant="outline" onClick={cancel}>
            {m.action_cancel({}, o)}
          </Button>
        )}
        <Button type="submit" className="ui-control" disabled={!valid}>
          <Search aria-hidden />
          {m.search_submit({}, o)}
        </Button>
      </div>
    </form>
  );
}

export default function Finder(props: Props) {
  const { id, locale, current, stores } = props;
  const o = { locale: locale as never };
  const [visit, setVisit] = useState<Visit>();
  const [read, setRead] = useState<Read>();
  const [editing, edit] = useState(false);
  const [selected, select] = useState<string>();
  const [paused, pause] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const restore = useRef<string | undefined>(undefined);
  const isCurrent = useEffectEvent(current);
  useReadingSuspension(
    () => {
      pause(true);
      setRead(undefined);
    },
    () => pause(false),
  );
  useEffect(() => {
    if (!visit || paused || !isCurrent()) return;
    const controller = new AbortController();
    const {
      needs: { text, store },
      cursor,
    } = visit;
    void readWithin(
      (signal) =>
        searchReleases({
          data: { locale, text, store, ...(cursor && { cursor }) },
          headers: csrfHeaders(),
          signal,
        }),
      controller.signal,
      searchReadTimeout,
    )
      .catch(() => ({ state: 'failed' as const }))
      .then((result) => {
        if (!controller.signal.aborted && isCurrent()) setRead(result);
      });
    return () => controller.abort();
  }, [visit, paused, locale]);

  function request(next: Visit) {
    edit(false);
    select(undefined);
    setRead(undefined);
    setVisit(next);
  }
  function start(needs: Needs) {
    request({ needs, cursor: undefined, trail: startTrail(undefined) });
  }
  useLayoutEffect(() => {
    const root = panel.current;
    if (!root || !visit || paused || (!read && !editing)) return;
    const target = restore.current && root.querySelector<HTMLElement>('[data-release="' + restore.current + '"]');
    restore.current = undefined;
    const first = target || root.querySelector<HTMLElement>('input,button');
    first?.focus({ preventScroll: true });
    if (target) target.scrollIntoView({ block: 'center' });
    else root.scrollTop = 0;
  }, [visit, read, selected, editing, paused]);
  function results(visit: Visit) {
    const { needs, cursor, trail } = visit;
    const rows = read?.state === 'ready' ? read.rows.filter((row) => row.id !== id) : [];
    const peers = identityPeers(
      rows,
      (row) => row.id,
      (row) => [row.title.text],
    );
    const candidate = rows.find((row) => row.id === selected);
    if (candidate)
      return (
        <Review
          {...props}
          needs={needs}
          candidate={candidate}
          back={() => {
            restore.current = candidate.id;
            select(undefined);
          }}
        />
      );
    const summary = [
      needs.text,
      options(stores).find((option) => option.value === needs.store)?.label,
      needs.system,
      needs.license,
    ]
      .filter(Boolean)
      .join(' · ');
    function move(target: string | undefined, movement: PageMove) {
      request({ needs, cursor: target, trail: advanceTrail(trail, cursor, target, movement) });
    }
    return (
      <div className="grid min-w-0 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <bdi className="min-w-32 flex-1 font-semibold">{summary || m.subject_releases({}, o)}</bdi>
          <Button type="button" variant="outline" className="ui-control-sm" onClick={() => edit(true)}>
            {m.software_alt_edit({}, o)}
          </Button>
        </div>
        {!read ? (
          <p role="status">{m.candidate_loading({}, o)}</p>
        ) : read.state !== 'ready' ? (
          <>
            <p role="alert">
              {read.state === 'restart' ? m.release_search_child_restart_needed({}, o) : m.search_failed({}, o)}
            </p>
            <div className="flex flex-wrap gap-2">
              {read.state === 'failed' && (
                <Button onClick={() => request({ ...visit })}>{m.subject_section_retry({}, o)}</Button>
              )}
              {cursor && (
                <Button variant="outline" onClick={() => start(needs)}>
                  {m.search_population_restart({}, o)}
                </Button>
              )}
            </div>
          </>
        ) : (
          <>
            {read.freshness !== 'current' && (
              <p className="text-muted-foreground">
                {read.freshness === 'catching-up'
                  ? m.search_context_catching_up({}, o)
                  : m.search_context_unavailable({}, o)}
              </p>
            )}
            {selected && <p role="status">{m.software_alt_changed({}, o)}</p>}
            {!rows.length ? (
              <p role="status">{m.software_alt_empty({}, o)}</p>
            ) : (
              <ul className="divide-y">
                {rows.map(({ id, title, description }) => {
                  const name = title.text || m.subject_value_unlabelled({}, o);
                  const suffix = peers.has(id) || !title.text ? shortenIdentifier(id, peers.get(id)) : '';
                  return (
                    <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                      <div className="min-w-0 flex-[1_1_12rem]">
                        <h3 className="font-semibold">
                          <bdi lang={title.lang ?? undefined}>{name}</bdi>{' '}
                          {suffix && <bdi className="font-mono text-xs text-muted-foreground">{suffix}</bdi>}
                        </h3>
                        <p className="line-clamp-3 text-muted-foreground" lang={description.lang ?? undefined}>
                          {description.text}
                        </p>
                      </div>
                      <Button
                        type="button"
                        data-release={id}
                        className="ui-control-sm"
                        variant="secondary"
                        onClick={() => select(id)}
                      >
                        {m.software_alt_compare({}, o)}
                        <span className="sr-only">
                          {' '}
                          · {name} {suffix}
                        </span>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
            <VisitedPageNavigation
              current={cursor}
              offered={read.next}
              section={m.search_results({}, o)}
              trail={trail}
              onSelect={move}
              locale={locale}
            />
          </>
        )}
      </div>
    );
  }
  return (
    <div ref={panel} className="min-h-0 min-w-0 overflow-y-auto overscroll-contain p-1 wrap-anywhere">
      {!visit || editing ? (
        <Criteria
          {...props}
          needs={visit?.needs ?? initial}
          apply={start}
          cancel={visit ? () => edit(false) : undefined}
        />
      ) : (
        results(visit)
      )}
    </div>
  );
}
