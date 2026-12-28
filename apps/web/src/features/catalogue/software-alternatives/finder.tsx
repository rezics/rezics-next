import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ListChecks, Search } from 'lucide-react';
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import { readWithin } from '../../../kernel/read-deadline';
import { m } from '../../../paraglide/messages.js';
import { isWithinGlobalSearchQueryLimit } from '../../../search/query-text-limit';
import { searchReadTimeout } from '../../../search/search-read-timeout';
import { SearchRecovery } from '../../../search/search-recovery-view';
import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../../../search/visited-pages';
import { csrfHeaders } from '../../../session/browser-state';
import type { ReleaseLinks, SoftwareDestination } from '../software-releases/model';
import type { ReleaseBrowser } from '../software-releases/file-model';
import { ReleaseDestinations } from '../software-releases/destinations';
import { useReadingSuspension } from '../subject-comparison/picker';
import { Decision } from './decision';
import { capacity, type Shortlist } from './shortlist';
import { Review } from './review';
import { searchReleases } from '../../../search/software-releases';

export type Needs = { text: string; store: SoftwareDestination | undefined; system: string; license: string };
type Props = {
  owner: string;
  id: string;
  locale: string;
  current: () => boolean;
  stores: ReleaseLinks | undefined;
  browser: ReleaseBrowser | undefined;
  licenseLabel: string;
  shortlist: Shortlist;
  review: boolean;
  direct: boolean;
  show: (review: boolean) => void;
  viewer: string | undefined;
};
type Visit = { needs: Needs; cursor: string | undefined; trail: PageTrail };
type Read = Awaited<ReturnType<typeof searchReleases>>;
const initial = { text: '', store: undefined, system: '', license: '' };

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
  browser,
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
      {stores && (stores.targets.length > 0 || (browser && stores.browse)) && (
        <ReleaseDestinations links={stores} browser={browser} locale={locale}>
          {(targets) => {
            const choices = draft.store ? [draft.store, ...targets] : targets;
            if (!choices.length) return null;
            return (
              <Field className="gap-1.5">
                <FieldLabel htmlFor={name}>{m.software_alt_store({}, o)}</FieldLabel>
                <ChoiceField
                  id={name}
                  wrap
                  items={[{ value: '', label: m.software_alt_any({}, o) }, ...options(choices)]}
                  value={draft.store?.id ?? ''}
                  onValueChange={(value) => {
                    const item = choices.find(({ id }) => id === value);
                    edit({ ...draft, store: item ? { id: item.id, label: item.label } : undefined });
                  }}
                />
              </Field>
            );
          }}
        </ReleaseDestinations>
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
  const { id, locale, current, owner, shortlist, review, show } = props;
  const { list, temporary } = shortlist;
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
          data: { locale, owner, text, store: store?.id ?? '', ...(cursor && { cursor }) },
          headers: csrfHeaders(),
          signal,
        }),
      controller.signal,
      searchReadTimeout,
    )
      .catch(() => ({ state: 'error', recovery: { status: 'unavailable' } }) as const)
      .then((result) => {
        if (!controller.signal.aborted && isCurrent()) setRead(result);
      });
    return () => controller.abort();
  }, [visit, paused, locale, owner]);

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
    if (!root || paused || (!review && visit && !read && !editing)) return;
    if (review) {
      root.scrollTop = 0;
      root.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
      return;
    }
    const target = restore.current && root.querySelector<HTMLElement>('[data-release="' + restore.current + '"]');
    restore.current = undefined;
    const first = target || root.querySelector<HTMLElement>(editing || !visit ? 'input' : 'button');
    first?.focus({ preventScroll: true });
    if (target) target.scrollIntoView({ block: 'center' });
    else root.scrollTop = 0;
  }, [visit, read, selected, editing, paused, review]);
  function keep(key: string, name: string, needs: Needs) {
    const kept = list?.ids.includes(key);
    return (
      <Button
        type="button"
        variant={kept ? 'secondary' : 'outline'}
        className="ui-control-sm"
        disabled={!kept && list?.ids.length === capacity}
        onClick={() => {
          if (kept) {
            restore.current = key;
            show(true);
          } else shortlist.keep(key, needs);
        }}
      >
        {kept ? m.software_choice_kept({}, o) : m.software_choice_keep({}, o)}
        <span className="sr-only"> · {name}</span>
      </Button>
    );
  }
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
          keep={keep(candidate.id, candidate.title.text, needs)}
          back={() => {
            restore.current = candidate.id;
            select(undefined);
          }}
        />
      );
    const summary = [needs.text, needs.store?.label, needs.system, needs.license].filter(Boolean).join(' · ');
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
          <SearchRecovery
            state={read.recovery}
            locale={locale}
            retryHref={window.location.pathname}
            restartHref={window.location.pathname}
            onRetry={() => request({ ...visit })}
            onRestart={() => start(needs)}
          />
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
            <p className="text-muted-foreground" role="status">
              {list?.ids.length === capacity ? m.software_choice_full({}, o) : m.software_choice_tab({}, o)}
            </p>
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
                      <div className="flex flex-wrap gap-2">
                        {keep(id, name + ' ' + suffix, needs)}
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
                      </div>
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
  if (props.direct && !list) return null;
  return (
    <div ref={panel} className="min-h-0 min-w-0 overflow-y-auto overscroll-contain p-1 wrap-anywhere">
      {list && temporary && <p role="alert">{m.software_choice_temporary({}, o)}</p>}
      {list && !review && !selected && !editing && (
        <Button type="button" className="ui-control-sm mb-3" onClick={() => show(true)}>
          <ListChecks aria-hidden /> {m.software_choice_list({ count: list.ids.length }, o)}
        </Button>
      )}
      {review && list ? (
        paused ? (
          <p role="status">{m.candidate_loading({}, o)}</p>
        ) : (
          <Decision
            list={list}
            startWithList={props.direct && list.chosen?.release !== id}
            locale={locale}
            licenseLabel={props.licenseLabel}
            viewer={props.viewer}
            back={() => show(false)}
            backLabel={
              props.direct
                ? m.subject_connections_return({}, o)
                : !visit
                  ? m.software_alt_find({}, o)
                  : selected
                    ? m.subject_compare_return({}, o)
                    : m.software_alt_back({}, o)
            }
            remove={(id) => {
              if (list.ids.length === 1) show(false);
              shortlist.remove(id);
            }}
            save={shortlist.save}
          />
        )
      ) : !visit || editing ? (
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
