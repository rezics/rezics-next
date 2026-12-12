import { Link, useRouter } from '@tanstack/react-router';
import { Plus, UsersRound } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { DiscoveryHomeLink } from '../../discovery/discovery-spotlight';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { SearchRealmDiscovery } from '../../search/realm-discovery';
import { AccountActionDialog } from '../../session/account-action-dialog';
import { useSession } from '../../session/query';
import { PageHeading } from '../../shell/page-heading';
import { DirectoryPresentation } from './RealmDiscoverySection';
import type { RealmDiscoverySort, RealmDiscoveryState } from './index';

const loading = { kind: 'loading' } satisfies RealmDiscoveryState;
const actionClass = 'h-auto min-h-9 max-w-full whitespace-normal text-start pointer-coarse:min-h-11';

function DirectoryActions({ locale }: { locale: Locale }) {
  const { state } = useSession();
  const options = { locale };
  const create = (
    <>
      <Plus aria-hidden="true" />
      {m.realm_setup_create_realm({}, options)}
    </>
  );
  if (state === 'signed-out')
    return (
      <AccountActionDialog
        returnTo={`/${locale}/realms/new`}
        trigger={<Button className={actionClass}>{create}</Button>}
      />
    );
  if (state !== 'signed-in') return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Link
        to="/realms"
        search={{}}
        preload={false}
        className={cn(buttonVariants({ variant: 'outline' }), actionClass)}
      >
        <UsersRound aria-hidden="true" />
        {m.realms_heading({}, options)}
      </Link>
      <Link to="/realms/new" preload={false} className={cn(buttonVariants(), actionClass)}>
        {create}
      </Link>
    </div>
  );
}

export function RealmDirectory({
  locale,
  sort,
  onSortChange,
  heading,
  zoneId,
  catalogue,
}: {
  locale: Locale;
  sort: RealmDiscoverySort;
  onSortChange: (sort: RealmDiscoverySort) => void;
  heading?: string;
  zoneId?: string;
  catalogue: boolean;
}) {
  const options = { locale };
  const router = useRouter();
  const home = !catalogue && sort === 'all';
  const title = heading ?? (home ? m.following_kind_realm({}, options) : m.realm_directory_heading({}, options));
  const choices = [
    ['all', home ? m.rw_shell_discover({}, options) : m.realm_directory_all({}, options)],
    ['popular', m.realm_discovery_popular({}, options)],
    ['trending', m.realm_discovery_trending({}, options)],
  ] as const;
  return (
    <div
      className={cn('mx-auto w-full min-w-0 wrap-anywhere text-foreground', home ? 'max-w-6xl' : 'max-w-4xl')}
      id="directory"
      data-slot="realm-directory"
    >
      <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 pb-5">
        <div className="min-w-0">
          <PageHeading>{title}</PageHeading>
          {!home && <DiscoveryHomeLink kind="realms" locale={locale} zoneId={zoneId} />}
        </div>
        <DirectoryActions locale={locale} />
      </header>
      <ToggleGroup
        aria-label={title}
        value={[sort]}
        onValueChange={([next]) => {
          if (next === 'all' || next === 'popular' || next === 'trending') onSortChange(next);
        }}
        spacing={1}
        className="mb-3 grid w-full grid-cols-3 items-stretch rounded-2xl bg-muted p-1 sm:w-fit sm:grid-cols-[repeat(3,minmax(0,auto))]"
      >
        {choices.map(([value, label]) => (
          <ToggleGroupItem
            key={value}
            value={value}
            className="h-auto min-h-11 min-w-0 rounded-xl px-2 py-2 text-center text-sm leading-snug whitespace-normal text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm sm:min-h-9 sm:px-4"
          >
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <DirectoryPresentation value={home ? { kind: 'discovery', zoneId } : { kind: 'catalogue' }}>
        <SearchRealmDiscovery
          key={home ? 'home' : 'catalogue'}
          initial={loading}
          locale={locale}
          sort={sort}
          directoryRouter={router}
        />
      </DirectoryPresentation>
    </div>
  );
}
