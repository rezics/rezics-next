import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useEffect, useId, useRef, useState } from 'react';
import type { HomeRealmRequest } from '../features/pages/home-feed-realms';
import { m } from '../paraglide/messages.js';
import { getLocale, locales } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';

type Realm = { realmId: string; title: string; address: string | null };
export type RealmChoice = Realm & { viewer: string | null; peers?: readonly string[] | undefined };
type Page = { realms: Realm[]; next: string | null };
export type RealmPickerSource = {
  page(viewer: string | null, cursor: string | undefined, signal: AbortSignal): Promise<Page>;
  find(viewer: string | null, query: HomeRealmRequest, signal: AbortSignal): Promise<Realm | null>;
};

/** A pasted link supplies only the exact Realm key. Never follow the link or forward arbitrary paths. */
export function realmPickerQuery(input: string, origin: string): HomeRealmRequest | null {
  let value = input.trim();
  if (!value || value.length > 2048 || value.includes('\\') || value.startsWith('//')) return null;
  let kind: 'id' | 'address' | undefined;
  if (value.startsWith('/') || /^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value, origin);
      if ((url.origin !== origin && url.origin !== 'https://rezics.com') || url.username || url.password) return null;
      const parts = url.pathname.split('/').slice(1);
      if (locales.some((locale) => locale === parts[0])) parts.shift();
      if (parts[0] !== 'realms') return null;
      kind = parts[1] === 'by-address' ? 'address' : 'id';
      value = decodeURIComponent(parts[kind === 'id' ? 1 : 2] ?? '');
    } catch {
      return null;
    }
  }
  if (kind !== 'address' && /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/iu.test(value))
    return { realmId: value.toLowerCase() };
  return kind !== 'id' && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(value) ? { address: value.toLowerCase() } : null;
}

const nativeRealms: RealmPickerSource = {
  async page(viewer, cursor, signal) {
    const data = cursor ? { cursor } : {};
    if (viewer !== null) {
      const { readMyRealmsPage } = await import('./realm-actions');
      const result = await readMyRealmsPage({ data, signal });
      if (!result.signedIn || result.readerOrigin?.kind !== 'session' || result.readerOrigin.subject !== viewer)
        throw new Error('Changed Realm reader');
      return {
        realms: result.realms.map(({ realmId, name }) => ({ realmId, title: name, address: null })),
        next: result.next ?? null,
      };
    }
    const { readRealmDiscovery } = await import('../search/realm-discovery-loader');
    const result = await readRealmDiscovery({ data: { ...data, locale: getLocale(), sort: 'all' }, signal });
    if (result.kind !== 'ready') throw new Error('Realm directory unavailable');
    return {
      realms: result.realms.map(({ realmId, name, address }) => ({ realmId, title: name, address })),
      next: result.next,
    };
  },
  async find(viewer, query, signal) {
    const { readHomeRealmChoice } = await import('../features/pages/home-queries');
    const result = await readHomeRealmChoice({
      data: { ...query, locale: getLocale(), ...(viewer === null ? {} : { viewer }) },
      signal,
    });
    if (result.status !== 'ready') return null;
    const { realmId, title, address } = result.realm;
    return { realmId, title, address };
  },
};

type Props = {
  label: string;
  emptyLabel?: string | undefined;
  viewer: string | null;
  value: RealmChoice | null;
  onValueChange: (value: RealmChoice | null) => void;
  onEditingChange?: (editing: boolean) => void;
  source?: RealmPickerSource | undefined;
  disabled?: boolean;
};

export function RealmName({ choice }: { choice: RealmChoice }) {
  return (
    <>
      <bdi>{choice.title || m.realm_resource_label()}</bdi>
      {choice.address && (
        <>
          {' '}
          · <bdi>{choice.address}</bdi>
        </>
      )}
      {(choice.peers || !choice.title) && (
        <>
          {' '}
          <ResourceIdentifier label={m.realm_resource_label()} peers={choice.peers} value={choice.realmId} />
        </>
      )}
    </>
  );
}

/** Opening the chooser is explicit. One page or lookup belongs to its reader and mounted visit. */
export function RealmPicker(props: Props) {
  return <ScopedRealmPicker {...props} key={JSON.stringify([props.viewer, getLocale()])} />;
}

function ScopedRealmPicker({
  label,
  emptyLabel,
  viewer,
  value,
  onValueChange,
  onEditingChange,
  disabled,
  source = nativeRealms,
}: Props) {
  const selected = value?.viewer === viewer ? value : null;
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, show] = useState(false);
  function toggle(next: boolean) {
    show(next);
    onEditingChange?.(next);
    if (!next) trigger.current?.focus();
  }
  function choose(realm: RealmChoice | null) {
    if (disabled) return;
    toggle(false);
    onValueChange(realm);
  }
  return (
    <div className="grid min-w-0 gap-3" role="group" aria-labelledby={id}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <div className="min-w-0 grow wrap-anywhere">
          <p id={id} className="text-sm font-medium">
            {label}
          </p>
          {selected ? <RealmName choice={selected} /> : emptyLabel}
        </div>
        <Button
          ref={trigger}
          className="ui-control"
          type="button"
          variant="outline"
          disabled={disabled}
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          {open ? m.action_cancel() : selected ? m.realm_publication_change() : m.realm_picker_choose()}
        </Button>
        {selected && !open && (
          <Button type="button" className="ui-control" variant="ghost" disabled={disabled} onClick={() => choose(null)}>
            {m.home_realm_clear()}
          </Button>
        )}
      </div>
      {open && !disabled && (
        <RealmOptions viewer={viewer} source={source} choose={choose} cancel={() => toggle(false)} />
      )}
    </div>
  );
}

function RealmOptions({
  viewer,
  source,
  choose,
  cancel,
}: {
  viewer: string | null;
  source: RealmPickerSource;
  choose: (value: RealmChoice) => void;
  cancel: () => void;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [cursor, changePage] = useState<string[]>([]);
  const [page, display] = useState<Page | null>();
  const [candidate, select] = useState<RealmChoice | null>(null);
  const [looking, search] = useState(false);
  const [error, report] = useState('');
  const pending = useRef<AbortController | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (page !== undefined || candidate || error) panel.current?.scrollIntoView?.({ block: 'nearest' });
  }, [page, candidate, error]);
  useEffect(() => {
    const request = new AbortController();
    display(undefined);
    void source.page(viewer, cursor.at(-1), request.signal).then(
      (result) => {
        if (!request.signal.aborted) display(result);
      },
      () => {
        if (!request.signal.aborted) display(null);
      },
    );
    return () => request.abort();
  }, [source, viewer, cursor]);
  useEffect(() => () => pending.current?.abort(), []);
  function edit(input: string) {
    pending.current?.abort();
    search(false);
    select(null);
    report('');
    setText(input);
  }
  async function lookup() {
    edit(text);
    const query = realmPickerQuery(text, location.origin);
    if (!query) return report(m.realm_picker_invalid());
    const request = new AbortController();
    pending.current = request;
    search(true);
    const result = await source.find(viewer, query, request.signal).catch(() => null);
    if (request.signal.aborted) return;
    search(false);
    if (!result) return report(m.home_realm_unavailable());
    select({ ...result, viewer });
  }
  const peers = identityPeers(
    page?.realms ?? [],
    (item) => item.realmId,
    (item) => [item.title, item.address],
  );
  return (
    <div
      ref={panel}
      className="grid min-w-0 scroll-mb-24 scroll-mt-24 gap-2"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          cancel();
        }
      }}
    >
      {page === undefined ? (
        <p role="status">{m.realm_discovery_loading()}</p>
      ) : !page ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {m.realm_discovery_unavailable()}
          <Button type="button" variant="outline" onClick={() => changePage([...cursor])}>
            {m.realm_discovery_retry()}
          </Button>
        </div>
      ) : (
        <>
          {page.realms.length > 0 ? (
            <>
              <label className="text-sm" htmlFor={id}>
                {viewer === null ? m.realm_picker_browse() : m.realms_heading()}
              </label>
              <NativeSelect
                className="w-full"
                id={id}
                value={text ? '' : (candidate?.realmId ?? '')}
                onChange={(event) => {
                  edit('');
                  const realm = page.realms.find((item) => item.realmId === event.currentTarget.value);
                  if (realm) select({ ...realm, viewer, peers: peers.get(realm.realmId) });
                }}
              >
                <NativeSelectOption value="">{m.realm_picker_choose()}</NativeSelectOption>
                {page.realms.map((item) => (
                  <NativeSelectOption key={item.realmId} value={item.realmId}>
                    {item.title || m.realm_resource_label()}
                    {item.address ? ' · ' + item.address : ''}
                    {!item.title || peers.has(item.realmId)
                      ? ' · ' + shortenIdentifier(item.realmId, peers.get(item.realmId))
                      : ''}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {page.next
                ? m.realm_discovery_page_empty()
                : viewer === null
                  ? m.realm_discovery_empty()
                  : m.realms_empty()}
            </p>
          )}
          {(cursor.length > 0 || page.next) && (
            <div className="flex flex-wrap gap-2">
              {cursor.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    edit('');
                    display(undefined);
                    changePage(cursor.slice(0, -1));
                  }}
                >
                  {m.realm_members_previous()}
                </Button>
              )}
              {page.next && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    edit('');
                    display(undefined);
                    changePage([...cursor, page.next!]);
                  }}
                >
                  {m.realms_more()}
                </Button>
              )}
            </div>
          )}
        </>
      )}
      <label className="text-sm" htmlFor={id + '-query'}>
        {m.realm_picker_input()}
      </label>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Input
          id={id + '-query'}
          className="ui-control min-w-0 grow basis-44"
          autoComplete="off"
          maxLength={2048}
          value={text}
          onChange={(event) => edit(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (text.trim() && !looking) void lookup();
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={looking || !text.trim()}
          onClick={() => void lookup()}
        >
          {looking ? m.home_realm_loading() : m.home_realm_lookup()}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {candidate && (
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <p role="status" className="min-w-0 grow wrap-anywhere">
            <RealmName choice={candidate} />
          </p>
          <Button type="button" className="ui-control" onClick={() => choose(candidate)}>
            {m.home_realm_select()}
          </Button>
        </div>
      )}
    </div>
  );
}
