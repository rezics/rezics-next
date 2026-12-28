import { Link, useRouter, type AnyRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef } from 'react';
import { Settings2Icon, ShieldAlertIcon, ShieldBanIcon } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { useRealmPageLifetime } from '../realm-page-lifetime';
import type { RealmHome } from '../realm-page-model';
import { managementOrigin } from './address';
import type { RealmPermissions } from './sections';

type Opener = { key: string; entry: 'overview' | 'settings' | 'bans' | 'moderation' };
const openers = new WeakMap<AnyRouter, Opener>();

/** Keep the authorized entry separate from reader destinations, even for a full owner. */
export function RealmManagementEntry({
  realm,
  href,
  locale,
  permissions,
  showSettings = false,
}: {
  realm: RealmHome;
  href: string;
  locale: string;
  permissions: RealmPermissions;
  showSettings?: boolean;
}) {
  const router = useRouter();
  const lifetime = useRealmPageLifetime();
  const from = managementOrigin(href, realm, locale);
  const key = JSON.stringify([realm.id, from, lifetime?.admission.sessionSubject, lifetime?.admission.sessionRevision]);
  const controls = useRef<HTMLDivElement>(null);
  const { manage, reports, bans, discussions } = permissions;

  useLayoutEffect(() => {
    const opener = openers.get(router);
    if (!opener || opener.key !== key || !lifetime?.current()) return;
    const target = controls.current?.querySelector<HTMLAnchorElement>(`[data-entry="${opener.entry}"]`);
    if (!target) {
      // A narrow role can arrive after the Realm. An intervening interaction owns focus.
      const cancel = () => {
        if (openers.get(router) === opener) openers.delete(router);
      };
      document.addEventListener('pointerdown', cancel, true);
      document.addEventListener('keydown', cancel, true);
      document.addEventListener('focusin', cancel);
      return () => {
        document.removeEventListener('pointerdown', cancel, true);
        document.removeEventListener('keydown', cancel, true);
        document.removeEventListener('focusin', cancel);
      };
    }
    openers.delete(router);
    const active = document.activeElement;
    if (active === document.body || active?.id === 'main-content') target.focus({ preventScroll: true });
  }, [router, key, lifetime, manage, bans, reports, discussions, showSettings]);

  function link(entry: Opener['entry']) {
    const Icon = { overview: Settings2Icon, settings: Settings2Icon, bans: ShieldBanIcon, moderation: ShieldAlertIcon }[
      entry
    ];
    const label = {
      overview: m.rw_realm_manage,
      settings: m.realm_view_settings,
      bans: m.realm_bans_heading,
      moderation: m.rw_realm_moderation,
    }[entry];
    return (
      <Link
        data-entry={entry}
        to="/realms/$id/manage"
        preload={false}
        params={{ id: realm.id }}
        search={{ ...(entry === 'overview' ? {} : { section: entry }), ...(from ? { from } : {}) }}
        className="ui-touch-target inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        onClick={(event) => {
          if (lifetime && !lifetime.current()) {
            event.preventDefault();
            return;
          }
          if (
            event.defaultPrevented ||
            event.button ||
            event.metaKey ||
            event.altKey ||
            event.ctrlKey ||
            event.shiftKey
          )
            return;
          openers.set(router, { key, entry });
        }}
      >
        <Icon aria-hidden className="size-4 shrink-0" />
        {label()}
      </Link>
    );
  }

  if (!manage && !reports && !bans && !discussions) return null;
  return (
    <div ref={controls} data-slot="community-management-entry" className="flex min-w-0 flex-wrap items-center gap-x-4">
      {manage && link(showSettings ? 'settings' : 'overview')}
      {(reports || discussions) && link('moderation')}
      {bans && !manage && link('bans')}
    </div>
  );
}
