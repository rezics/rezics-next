import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Plus } from 'lucide-react';
import { getBlogLinks } from '../../blog/bridge/links';
import { isLocale } from '../../paraglide/runtime.js';
import { Exposure } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { useDirectoryHref } from '../../shell/sidebar-controls';
import type { FollowingKind } from './address';
import { followingHeading } from './labels';

const createClass = buttonVariants({ variant: 'ghost', className: 'ui-control max-w-full whitespace-normal' });

function CreateLink({ kind, locale }: { kind: FollowingKind; locale: string }) {
  const link = (path: string, label: string) => (
    <a href={`/${locale}${path}`} className={createClass}>
      <Plus aria-hidden="true" />
      {label}
    </a>
  );
  switch (kind) {
    case 'zone':
      return link('/my/zones/new', m.zones_owner_create());
    case 'realm':
      return <Exposure operation="realm.create">{link('/realms/new', m.realm_setup_create_realm())}</Exposure>;
    case 'subject':
      return <Exposure operation="subject.create">{link('/catalogue/new', m.catalogue_create_title())}</Exposure>;
    case 'collection':
      return <Exposure operation="collection.create">{link('/collections/new', m.library_collection_new())}</Exposure>;
    default:
      return null;
  }
}

function BrowseLink({ path, locale, accounts = false }: { path: string; locale: string; accounts?: boolean }) {
  return (
    <a
      href={`/${locale}${path}`}
      className={buttonVariants({ variant: 'outline', className: 'ui-control max-w-full whitespace-normal' })}
    >
      {accounts ? m.following_browse_accounts() : m.library_browse()}
    </a>
  );
}

function BrowseDirectory({ kind, locale }: { kind: 'zone' | 'realm'; locale: string }) {
  const path = useDirectoryHref(kind);
  return <BrowseLink path={path} locale={locale} />;
}

export function FollowingDirectoryLinks({ kind, locale }: { kind: FollowingKind; locale: string }) {
  if (kind === 'all' || kind === 'realm_category') return null;
  if (kind === 'page')
    return isLocale(locale) ? (
      <a
        href={getBlogLinks(locale).desk() + '#following'}
        className={buttonVariants({ variant: 'outline', className: 'ui-control max-w-full whitespace-normal' })}
      >
        {m.blog_reading_library_subscriptions()}
      </a>
    ) : null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <nav aria-label={followingHeading(kind)} className="flex min-w-0 flex-wrap items-center gap-1">
        {kind === 'zone' || kind === 'realm' ? (
          <BrowseDirectory kind={kind} locale={locale} />
        ) : kind === 'organization' || kind === 'actor' ? (
          <BrowseLink path="/search?kinds=account" locale={locale} accounts />
        ) : (
          <BrowseLink path={kind === 'collection' ? '/collections' : '/discover'} locale={locale} />
        )}
      </nav>
      <CreateLink kind={kind} locale={locale} />
    </div>
  );
}
