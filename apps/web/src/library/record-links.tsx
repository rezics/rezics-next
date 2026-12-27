import { Link } from '@tanstack/react-router';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDownIcon, ChevronRight, EyeIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { LibraryKinds, libraryKindLink } from './workspace/library-kinds';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { audienceLabel, type RecordAudience } from './record-audience';

export const recordKinds = ['everything', 'tracked', 'likes', 'ratings', 'following', 'favorites'] as const;
export type RecordKind = (typeof recordKinds)[number];
export type AudienceSelection = RecordAudience | 'all';
export type RecordSelection = {
  kind: RecordKind;
  audience: AudienceSelection;
  accountId?: string;
  state?: string;
  profileId?: string;
};

export function recordKindLabel(kind: RecordKind) {
  switch (kind) {
    case 'everything':
      return m.library_dynamic_everything();
    case 'tracked':
      return m.library_nav_tracked_entries();
    case 'likes':
      return m.library_dynamic_liked();
    case 'ratings':
      return m.library_record_ratings();
    case 'following':
      return m.library_nav_following();
    case 'favorites':
      return m.favorites_heading();
  }
}

export function recordHref(locale: string, selection: RecordSelection) {
  const params = new URLSearchParams({ kind: selection.kind });
  if (selection.accountId) params.set('accountId', selection.accountId);
  else if (selection.audience !== 'all') params.set('audience', selection.audience);
  if (selection.kind === 'tracked' && selection.state) {
    params.set('state', selection.state);
    if (selection.profileId) params.set('profileId', selection.profileId);
  }
  return `/${locale}/library/records?${params}`;
}

export function ManageRecordVisibility({ selection, menu = false }: { selection: RecordSelection; menu?: boolean }) {
  if (selection.kind === 'likes' && !menu)
    return (
      <a
        className="ui-control flex min-w-0 items-center justify-between gap-3 py-1 text-sm font-medium hover:underline"
        href={recordHref(getLocale(), selection)}
      >
        <span className="grid gap-1">
          {m.library_liked_all()}
          <span className="text-muted-foreground font-normal">{m.library_manage_likes()}</span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
      </a>
    );
  return (
    <a
      className={
        menu
          ? 'ui-menu-row'
          : 'ui-control inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline'
      }
      href={recordHref(getLocale(), selection)}
    >
      {!menu && <EyeIcon aria-hidden className="size-4" />}
      {selection.kind === 'likes' ? m.library_manage_likes() : m.library_manage_status()}
    </a>
  );
}

export function ChangedRecordLink({ selection, audience }: { selection: RecordSelection; audience: RecordAudience }) {
  return (
    <Link className="underline underline-offset-4" to="/library/records" search={{ ...selection, audience }}>
      {m.library_collection_visibility()} · {audienceLabel(audience)}
    </Link>
  );
}

function RecordAudienceLinks({ selection }: { selection: RecordSelection }) {
  return (
    <nav className="grid p-1 text-sm" aria-label={m.library_collection_visibility()}>
      {(['all', 'public', 'private'] as const).map((audience) => (
        <Link
          to="/library/records"
          activeOptions={{ exact: true }}
          key={audience}
          search={{ ...selection, audience }}
          aria-current={audience === selection.audience ? 'page' : undefined}
          className="ui-control inline-flex items-center rounded-md px-3 text-muted-foreground hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:text-foreground"
        >
          {audience === 'all'
            ? m.library_state_all()
            : audience === 'public'
              ? m.library_visibility_public()
              : m.library_visibility_private()}
        </Link>
      ))}
    </nav>
  );
}

export function RecordFilter({ title, value, children }: { title: string; value: string; children: ReactNode }) {
  return (
    <Menu
      title={title}
      closeOnNavigation
      trigger={
        <Button variant="outline" className="ui-control max-w-full">
          <span className="text-muted-foreground">{title}</span>
          <span className="min-w-0 whitespace-normal wrap-anywhere">{value}</span>
          <ChevronDownIcon aria-hidden />
        </Button>
      }
      content={children}
    />
  );
}

export function RecordFilters({ selection, children }: { selection: RecordSelection; children?: ReactNode }) {
  const { accountId, audience } = selection;
  if (accountId && !children) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {!accountId && (
        <RecordFilter
          title={m.library_collection_visibility()}
          value={audience === 'all' ? m.library_state_all() : audienceLabel(audience)}
        >
          <RecordAudienceLinks selection={selection} />
        </RecordFilter>
      )}
      {children}
    </div>
  );
}

export function RecordKinds({ selection }: { selection: RecordSelection }) {
  return (
    <LibraryKinds label={m.library_records()}>
      {recordKinds.map((kind) => (
        <Link
          to="/library/records"
          activeOptions={{ exact: true }}
          key={kind}
          className={libraryKindLink}
          aria-current={kind === selection.kind ? 'page' : undefined}
          search={{
            kind,
            audience: selection.audience,
            ...(selection.accountId ? { accountId: selection.accountId } : {}),
          }}
        >
          {recordKindLabel(kind)}
        </Link>
      ))}
    </LibraryKinds>
  );
}
