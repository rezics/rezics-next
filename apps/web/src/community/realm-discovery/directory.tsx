import { Link, useRouter } from '@tanstack/react-router';
import { Plus, UsersRound } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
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
}: {
  locale: Locale;
  sort: RealmDiscoverySort;
  onSortChange: (sort: RealmDiscoverySort) => void;
  heading?: string;
}) {
  const options = { locale };
  const router = useRouter();
  const title = heading ?? m.realm_directory_heading({}, options);
  const choices = [
    ['all', m.realm_directory_all({}, options)],
    ['popular', m.realm_discovery_popular({}, options)],
    ['trending', m.realm_discovery_trending({}, options)],
  ] as const;
  return (
    <div className="w-full min-w-0 max-w-4xl wrap-anywhere text-foreground" data-slot="realm-directory">
      <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 pb-5">
        <PageHeading>{title}</PageHeading>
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
      <DirectoryPresentation value>
        <SearchRealmDiscovery initial={loading} locale={locale} sort={sort} directoryRouter={router} />
      </DirectoryPresentation>
    </div>
  );
}
