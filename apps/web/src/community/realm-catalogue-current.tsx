import { useCallback, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useLocation } from '@tanstack/react-router';
import { getLocale } from '../paraglide/runtime.js';
import { coverSrc } from '../media/cover-src';
import { useAdvancedSearch } from '../search/advanced-admission';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import type { HeaderSearchPreset } from '../search/header-search/types';
import { useSession } from '../session/query';
import { useLocalProductPath } from '../shell/path-link';
import { communityAvatarVariant } from './community-presentation-parts';
import type { RealmPageData } from './realm-page-model';
import { useRealmPageLifetime } from './realm-page-lifetime';
import { realmCatalogueEntry } from './realm-catalogue-entry';
import { RealmCatalogueNavigation } from './realm-catalogue-navigation';
import { realmViewHref } from './realm-community/views';
import { realmHomePath } from './realm-destination';
import { RealmCatalogueSearch } from '../search/search';

const subscribeStandalone = () => () => {};
const currentStandalone = () => true;

/**
 * The route host owns read/session admission. This smaller boundary owns only a local entry visit:
 * changing a read, route, locale or reader releases its draft and fences detached event handlers.
 * No catalogue or participation read is started here.
 */
export function RealmCatalogueCurrent({
  page,
  available,
  headingId,
  sourceRevision = 0,
  isCurrentSource,
  searchDefaults,
  visible = true,
}: {
  page: RealmPageData;
  available: boolean;
  headingId: string;
  sourceRevision?: number;
  isCurrentSource?: () => boolean;
  searchDefaults?: HeaderSearchPreset['params'];
  visible?: boolean;
}) {
  const lifetime = useRealmPageLifetime();
  const readerCurrent = useSyncExternalStore(
    lifetime?.subscribe ?? subscribeStandalone,
    lifetime?.current ?? currentStandalone,
    lifetime ? () => false : currentStandalone,
  );
  const session = useSession();
  const location = useLocation();
  const locale = getLocale();
  const serial = useRef(0);
  const realm = page.realm;
  const entry = useMemo(() => realmCatalogueEntry(realm?.id, locale), [realm?.id, locale]);
  const localSearch = useLocalProductPath('/search');
  const searchAdmitted = useAdvancedSearch();
  const target = lifetime?.admission.target;
  const address = target?.kind === 'address' ? target.address : null;
  // A fresh catalogue visit resets both continuations. Only the current Realm can supply its membership.
  const searchAction = localSearch
    ? entry?.searchAction
    : entry && readerCurrent && searchAdmitted
      ? realmViewHref(`/${locale}${realmHomePath(entry.realmId, address)}`, 'catalogue')
      : undefined;
  const admitted = Boolean(
    available &&
    realm &&
    entry &&
    realm.presentation?.state !== 'hidden' &&
    realm.continuity?.ownershipState !== 'orphaned' &&
    (realm.credentialMode !== 'session' || (session.state === 'signed-in' && session.subject)) &&
    (!lifetime || lifetime.admitted()),
  );
  const source = useMemo(
    () => ({ serial: ++serial.current, active: true, connected: false }),
    [
      page,
      realm,
      sourceRevision,
      admitted,
      searchAction,
      locale,
      location.pathname,
      lifetime,
      session.state,
      session.subject,
      session.csrfToken,
    ],
  );
  const current = useRef(source);
  // Retire during replacement render, before effects and before the successor can expose controls.
  if (current.current !== source) current.current.active = false;
  current.current = source;
  useLayoutEffect(() => {
    source.connected = true;
    return () => {
      source.connected = false;
    };
  }, [source]);
  const isCurrent = useCallback(
    () =>
      source.active &&
      source.connected &&
      current.current === source &&
      isCurrentSource?.() !== false &&
      admitted &&
      readerCurrent &&
      (!lifetime || lifetime.current()),
    [source, isCurrentSource, admitted, readerCurrent, lifetime],
  );
  const community = realm?.presentation?.state === 'available' ? realm.presentation.value : null;
  const preset = useMemo((): HeaderSearchPreset | null => {
    if (!admitted || !entry || !realm) return null;
    const avatar = community?.avatar.state === 'available' ? community.avatar.value : null;
    const variant = communityAvatarVariant(avatar);
    return {
      scope: {
        kind: 'Realm',
        id: entry.realmId,
        name: community?.name ?? realm.title,
        ...(searchAction ? { searchAction } : {}),
        ...(avatar && variant ? { image: coverSrc(avatar.id, variant.format, variant.width) } : {}),
      },
      ...(searchDefaults ? { params: searchDefaults } : {}),
      isCurrent,
    };
  }, [admitted, community, entry, isCurrent, realm, searchAction, searchDefaults]);
  useRegisterHeaderSearchPreset(preset);
  if (!visible) return null;
  return (
    <>
      <RealmCatalogueNavigation
        key={`navigation-${source.serial}`}
        headingId={headingId}
        browseHref={
          admitted && searchAction ? (localSearch ? searchAction : `${searchAction}#realm-catalogue-works`) : null
        }
        locale={locale}
        isCurrent={isCurrent}
      />
      {admitted && entry ? (
        <RealmCatalogueSearch
          key={`catalogue-${source.serial}`}
          realmId={entry.realmId}
          locale={locale}
          enabled={readerCurrent && isCurrentSource?.() !== false}
          isCurrent={isCurrent}
        />
      ) : null}
    </>
  );
}
