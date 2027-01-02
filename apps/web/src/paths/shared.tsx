import type { PathBinding, PathFamily, PathTarget } from '@rezics/operations/paths';
import { identityPeers } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Check, Copy, Star } from 'lucide-react';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useId, useState } from 'react';
import { ShareLinkField } from '../media/share-link-field';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { useAdmittedPageTrail } from '../search/use-admitted-page-trail';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { browserSessionOwner } from '../session/browser-state';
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

export function TargetIdentity({ target, bindings = [] }: { target: PathTarget; bindings?: readonly PathBinding[] }) {
  const label = familyName(target.family);
  const title = target.title && target.title !== target.id ? target.title : null;
  const page = target.family === 'zone-page';
  const identity = (row: PathTarget) => row.zoneId ?? row.id;
  const comparable = bindings
    .map(({ target }) => target)
    .filter((row) => row.family === target.family && row.route === target.route);
  const unique = new Map(comparable.map((row) => [identity(row), row]));
  const peers = identityPeers([...unique.values()], identity, (row) => [row.title, row.handle]).get(identity(target));
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted-foreground wrap-anywhere">
      <span>{label}</span>
      {title && <bdi className="text-foreground">{title}</bdi>}
      {target.handle && <bdi dir="ltr">@{target.handle}</bdi>}
      {page && target.zoneId && (!title || peers) && (
        <ResourceIdentifier
          label={familyName('zone')}
          value={target.zoneId}
          peers={bindings.flatMap(({ target }) => (target.zoneId ? [target.zoneId] : []))}
        />
      )}
      {page && target.route !== undefined && <bdi dir="ltr">{target.route ? '/' + target.route : m.zone_home()}</bdi>}
      {(page ? target.route === undefined : peers || (!title && !target.handle)) && (
        <ResourceIdentifier
          value={target.id}
          label={label}
          peers={page ? undefined : peers}
          full={target.family === 'plugin' || target.family === 'launcher-package'}
        />
      )}
    </div>
  );
}

export function PathLink({
  label,
  href,
  binding,
  row,
  compact,
}: {
  label: string;
  href: string;
  binding: PathBinding;
  row?: boolean;
  compact?: boolean;
}) {
  const status = useId();
  const { namespaceId, path, target } = binding;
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
      <div className="flex min-w-0 flex-wrap items-center gap-x-2">
        <div className="flex min-w-0 items-center gap-1">
          <a
            dir="ltr"
            href={href}
            data-path-binding={
              row ? JSON.stringify([namespaceId, path, target.family, target.zoneId, target.id, href]) : undefined
            }
            aria-describedby={status}
            className="inline-flex ui-control-sm min-w-0 items-center font-medium text-destination underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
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
        </div>
        {binding.primary ? (
          <span
            id={status}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground"
            title={m.zone_name_primary()}
          >
            <Star aria-hidden className="size-3.5" />
            <span className={compact ? 'sr-only sm:not-sr-only' : undefined}>{m.zone_name_primary()}</span>
          </span>
        ) : (
          <Badge id={status} variant="outline">
            {m.work_names_alias()}
          </Badge>
        )}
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
  section,
  viewer,
  roots = false,
}: {
  after: string | undefined;
  next: string | null;
  href: (cursor?: string) => string;
  section: string;
  viewer: string | null;
  roots?: boolean;
}) {
  const router = useRouter();
  const session = browserSessionOwner.getSnapshot().revision;
  // Changing a sibling directory must neither renumber this one nor lose its cursor in the URL.
  const root = new URL(href(), 'https://rezics.invalid');
  root.searchParams.delete('after');
  root.searchParams.delete('rootsAfter');
  root.searchParams.sort();
  const scope = JSON.stringify([viewer, session, section, root.href]);
  const trail = useAdmittedPageTrail(scope, after, next, 'ready', roots ? 'path-roots' : 'path-bindings');
  return (
    <VisitedPageNavigation
      section={section}
      current={after}
      offered={next}
      href={href}
      trail={trail}
      onMove={({ href }) => {
        if (session === browserSessionOwner.getSnapshot().revision) void router.navigate({ href });
      }}
    />
  );
}
