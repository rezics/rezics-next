import type { HomeRealmRequest } from '../features/pages/realm-lookup';
import { m } from '../paraglide/messages.js';
import { getLocale, locales } from '../paraglide/runtime.js';
import {
  ResourcePicker,
  PickedName,
  type ResourcePickerProps,
  type ResourceChoice,
  type PickerSource,
} from '../resource-picker';

type Realm = { realmId: string; title: string; address: string | null };
export type RealmChoice = ResourceChoice<Realm>;
type Page = { realms: Realm[]; next: string | null };
export type RealmPickerSource = PickerSource<Realm, Page, HomeRealmRequest>;

/** A pasted link supplies only the exact Realm key. Never follow the link or forward arbitrary paths. */
export function realmPickerQuery(input: string, origin: string): HomeRealmRequest | null {
  let value = input.trim();
  if (!value || value.length > 2048 || value.includes('\\') || value.startsWith('//')) return null;
  let kind: 'id' | 'address' | undefined;
  if (value.startsWith('r/')) {
    kind = 'address';
    value = value.slice(2);
  } else if (value.startsWith('/') || /^https?:\/\//i.test(value)) {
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

export const nativeRealms: RealmPickerSource = {
  async page(viewer, cursor, signal) {
    const data = cursor ? { cursor } : {};
    if (viewer !== null) {
      const { readMyRealmsPage } = await import('./my-realms-actions');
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

function reference(realm: Realm) {
  return { id: realm.realmId, detail: realm.address };
}

export function RealmName({ choice }: { choice: RealmChoice }) {
  return <PickedName value={choice} reference={reference} fallback={m.realm_resource_label()} />;
}

type Props = ResourcePickerProps<Realm> & { source?: RealmPickerSource | undefined };

export function RealmPicker({ source = nativeRealms, ...props }: Props) {
  return (
    <ResourcePicker
      {...props}
      source={source}
      items={(page) => page.realms}
      reference={reference}
      parse={realmPickerQuery}
      messages={{
        fallback: m.realm_resource_label(),
        change: m.realm_publication_change(),
        choose: m.realm_picker_choose(),
        clear: m.home_realm_clear(),
        input: m.realm_picker_input(),
        invalid: m.realm_picker_invalid(),
        unavailable: m.home_realm_unavailable(),
        loading: m.realm_discovery_loading(),
        failed: m.realm_discovery_unavailable(),
        retry: m.realm_discovery_retry(),
        directory: props.viewer === null ? m.realm_picker_browse() : m.realms_heading(),
        emptyPage: m.realm_discovery_page_empty(),
        empty: props.viewer === null ? m.realm_discovery_empty() : m.realms_empty(),
        previous: m.realm_members_previous(),
        more: m.realms_more(),
        looking: m.home_realm_loading(),
        lookup: m.home_realm_lookup(),
        confirm: m.home_realm_select(),
      }}
    />
  );
}
