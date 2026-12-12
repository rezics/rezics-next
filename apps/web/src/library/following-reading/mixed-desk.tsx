import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@rezics/ui/shadcn/collapsible';
import { ChevronDown, MessagesSquare } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { realmPlace } from '../../community/realm-community/discussion-address';
import { m } from '../../paraglide/messages.js';
import { loadMixedDiscussions } from './mixed-actions';
import type { MixedSource } from './mixed-reader';
import { MixedResults } from './mixed-results';
import type { FollowingRow } from './presentation';

type NamedRealm = { id: string; title: string };
type Reader = { locale: string; reader: string; credential: () => string | null };
export type MixedRealmSelection = Reader & {
  selected: readonly string[];
  setSelected: (ids: readonly string[], resolved?: readonly NamedRealm[]) => boolean;
  available: readonly NamedRealm[];
  busy: boolean;
};
type PanelProps = Reader & { lists?: ComponentType<MixedRealmSelection> | undefined };
type Selection = {
  ids: string[];
  names: Map<string, string | null>;
  pages: Map<string, MixedSource>;
  loading: string[];
};
const control = 'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere sm:min-h-9';

/** A replacement of the enclosing FULL page also replaces this entire visit. */
export function MixedRealmDesk({ rows, ...props }: PanelProps & { rows: FollowingRow[] }) {
  const [open, setOpen] = useState(false);
  const choices = new Map<string, string>();
  for (const { title, follow, destination } of rows) {
    if (
      follow.state === 'following' &&
      follow.targetType === 'realm' &&
      follow.target?.id === follow.targetId &&
      follow.target.type === 'realm' &&
      destination?.kind === 'realm' &&
      realmPlace(follow.targetId) &&
      title.text.trim()
    )
      choices.set(follow.targetId, title.text);
  }
  if (!choices.size && !props.lists) return null;
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="min-w-0 border-b pb-3">
      <h2>
        <CollapsibleTrigger className={buttonVariants({ variant: 'outline', className: control })}>
          <MessagesSquare aria-hidden="true" />
          {m.gapmix_title()}
          <ChevronDown aria-hidden="true" className={open ? 'rotate-180' : ''} />
        </CollapsibleTrigger>
      </h2>
      {open && (
        <CollapsibleContent>
          <Picker {...props} choices={choices} />
        </CollapsibleContent>
      )}
    </Collapsible>
  );
}

function Picker({ choices, reader, locale, credential, lists: Lists }: PanelProps & { choices: Map<string, string> }) {
  const prefix = useId();
  const [selection, update] = useState<Selection>(() => ({
    ids: [],
    names: new Map(choices),
    pages: new Map(),
    loading: [],
  }));
  const latest = useRef(selection);
  const loadButton = useRef<HTMLButtonElement>(null);
  const mounted = useRef(false);
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pending.current?.abort();
      pending.current = null;
    };
  }, []);

  const { ids, names, pages, loading } = selection;
  const busy = loading.length > 0;
  const available = [...names].flatMap(([id, title]) => (title ? [{ id, title }] : []));
  function commit(next: Selection) {
    latest.current = next;
    update(next);
  }
  const current = () => mounted.current && latest.current === selection && !!credential();

  // A named list may supply fresh native labels outside this page. Install all its IDs or leave this view unchanged.
  function setSelected(next: readonly string[], resolved: readonly NamedRealm[] = []) {
    if (!current() || pending.current || next.length > 4 || new Set(next).size !== next.length) return false;
    if (resolved.length > next.length || new Set(resolved.map(({ id }) => id)).size !== resolved.length) return false;
    const labels = new Map([...names].filter(([id]) => choices.has(id) || next.includes(id)));
    for (const { id, title } of resolved) {
      if (!next.includes(id) || !realmPlace(id) || typeof title !== 'string' || !title.trim() || title.length > 4096)
        return false;
      labels.set(id, title);
    }
    if (next.some((id) => !realmPlace(id) || (!labels.get(id) && !ids.includes(id)))) return false;
    commit({ names: labels, ids: [...next], pages: new Map(), loading: [] });
    return true;
  }

  async function read(requested: string[]) {
    const csrf = credential();
    if (!csrf || !current() || pending.current || !requested.length || requested.some((id) => !ids.includes(id)))
      return;
    const controller = new AbortController();
    pending.current = controller;
    const retained = new Map(pages);
    for (const id of requested) retained.delete(id);
    const active = { ...selection, pages: retained, loading: requested };
    commit(active);
    try {
      const result = await loadMixedDiscussions({
        data: { ids: requested, reader, locale },
        headers: { 'X-CSRF-Token': csrf },
        signal: controller.signal,
      }).catch(() => null);
      if (!mounted.current || latest.current !== active || pending.current !== controller || credential() !== csrf)
        return;
      const admitted =
        result !== null &&
        result.reader === reader &&
        result.locale === locale &&
        result.sources.length === requested.length &&
        result.sources.every((source, index) => source.id === requested[index]);
      const refreshed = new Map(retained);
      const labels = new Map(names);
      // A reader-wide refusal retires even the sources that weren't part of a single-source retry.
      const received: MixedSource[] = admitted ? result.sources : ids.map((id) => ({ id, state: 'unavailable' }));
      for (const source of received) {
        refreshed.set(source.id, source);
        labels.set(source.id, source.state === 'ready' ? source.title : null);
      }
      commit({ ids, names: labels, pages: refreshed, loading: [] });
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }

  return (
    <div className="min-w-0 space-y-3 pt-3 text-sm wrap-anywhere">
      <fieldset className="min-w-0">
        <legend className="max-w-prose pb-2 text-muted-foreground">{m.gapmix_scope()}</legend>
        <div className="grid min-w-0 gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
          {[...names].map(([id, title], index) => {
            const selected = ids.includes(id);
            if (!title && !selected) return null;
            const input = prefix + '-realm-' + index;
            return (
              <div key={id} className="flex min-w-0 items-center gap-3">
                <Checkbox
                  id={input}
                  disabled={busy || (!selected && ids.length >= 4)}
                  checked={selected}
                  onCheckedChange={() => setSelected(selected ? ids.filter((item) => item !== id) : [...ids, id])}
                />
                <label htmlFor={input} className="flex min-h-11 min-w-0 flex-1 items-center py-1 sm:min-h-9">
                  <bdi>{title ?? m.gapmix_source({ number: String(ids.indexOf(id) + 1) })}</bdi>
                </label>
              </div>
            );
          })}
        </div>
      </fieldset>
      {Lists && (
        <Lists
          selected={ids}
          setSelected={setSelected}
          available={available}
          busy={busy}
          reader={reader}
          locale={locale}
          credential={credential}
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          ref={loadButton}
          type="button"
          className={control}
          disabled={!ids.length || busy}
          focusableWhenDisabled
          onClick={() => void read(ids)}
        >
          {pages.size && !busy ? m.managed_refresh() : m.gapmix_load({ count: String(ids.length) })}
        </Button>
        <span role="status" className="text-muted-foreground">
          {busy ? m.gapmix_loading() : null}
        </span>
      </div>
      {pages.size > 0 && (
        <MixedResults
          sources={ids.flatMap((id, index) => {
            const page = pages.get(id);
            return page ? [{ page, number: index + 1 }] : [];
          })}
          locale={locale}
          current={current}
          busy={busy}
          retry={(id) => {
            loadButton.current?.focus();
            void read([id]);
          }}
        />
      )}
    </div>
  );
}
