import type { PathFamily, PathTarget } from '@rezics/operations/paths';
import { Button } from '@rezics/ui/shadcn/button';
import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ShareLinkField } from '../media/share-link-field';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { browserPublicOrigin } from '../shell/origin';

export const linkClass =
  'inline-flex ui-control items-center gap-1.5 text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring';
export const headingClass = 'text-lg font-semibold tracking-tight';

export function familyName(family: PathFamily) {
  switch (family) {
    case 'subject':
      return m.home_card_kind_subject();
    case 'post':
      return m.own_media_container_post();
    case 'thread':
      return m.own_media_container_thread();
    case 'realm':
      return m.library_following_kind_realm();
    case 'zone':
      return m.library_following_kind_zone();
    case 'zone-page':
      return m.paths_zone_page();
    case 'collection':
      return m.library_following_kind_collection();
    case 'conversation':
      return m.library_archive_recovery_conversation();
    case 'account':
      return m.home_card_kind_account();
    case 'launcher-package':
      return m.paths_package();
    case 'namespace':
      return m.paths_namespace();
    case 'plugin':
      return m.rw_catalogue_code_plugin();
  }
}

export function TargetIdentity({ target }: { target: PathTarget }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
      <span>
        {[familyName(target.family), target.title || (target.handle ? '@' + target.handle : '')]
          .filter(Boolean)
          .join(' · ')}
      </span>
      {target.zoneId && <ResourceIdentifier value={target.zoneId} />}
      <ResourceIdentifier value={target.id} />
    </div>
  );
}

export function PathLink({ label, href }: { label: string; href: string }) {
  const [copy, setCopy] = useState<'copied' | { manual: string }>();
  useEffect(() => {
    if (copy !== 'copied') return;
    const timer = setTimeout(() => setCopy(undefined), 2500);
    return () => clearTimeout(timer);
  }, [copy]);
  async function copyLink() {
    const url = new URL(href, browserPublicOrigin()).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopy('copied');
    } catch {
      setCopy({ manual: url });
    }
  }
  const copyLabel = copy === 'copied' ? m.board_feed_link_copied() : m.report_copy();
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-center gap-1">
        <a
          dir="ltr"
          href={href}
          className="min-w-0 font-medium text-destination wrap-anywhere underline-offset-4 hover:underline"
        >
          {label}
        </a>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="ui-touch-target text-muted-foreground"
          title={copyLabel}
          aria-label={copyLabel + ' · ' + label}
          onClick={() => void copyLink()}
        >
          {copy === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
        </Button>
        <span role="status" className="sr-only">
          {copy === 'copied' && copyLabel}
        </span>
      </div>
      {copy && copy !== 'copied' && (
        <div className="grid gap-1 py-2 text-sm">
          <p role="status">{m.save_to_rezics_copy_failed()}</p>
          <ShareLinkField value={copy.manual} aria-label={m.report_copy()} onDismiss={() => setCopy(undefined)} />
        </div>
      )}
    </div>
  );
}

export function PageLinks({
  after,
  next,
  href,
}: {
  after: string | undefined;
  next: string | null;
  href: (cursor?: string) => string;
}) {
  if (!after && !next) return null;
  return (
    <div className="flex flex-wrap items-center gap-4">
      {after && (
        <a className={linkClass} href={href()}>
          {m.settings_managed_first_page()}
        </a>
      )}
      {next && (
        <a className={linkClass} href={href(next)}>
          {m.search_window_next()}
        </a>
      )}
    </div>
  );
}
