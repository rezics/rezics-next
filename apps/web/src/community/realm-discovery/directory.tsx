import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { SearchRealmDiscovery } from '../../search/realm-discovery';
import type { RealmDiscoverySort, RealmDiscoveryState } from './index';

const loading = { kind: 'loading' } satisfies RealmDiscoveryState;

export function RealmDirectory({
  locale,
  sort,
  onSortChange,
}: {
  locale: Locale;
  sort: RealmDiscoverySort;
  onSortChange: (sort: RealmDiscoverySort) => void;
}) {
  const options = { locale };
  return (
    <div className="flex w-full max-w-3xl flex-col gap-6">
      <h1 className="text-2xl font-semibold">{m.realm_directory_heading({}, options)}</h1>
      <ToggleGroup
        aria-label={m.realm_directory_heading({}, options)}
        variant="outline"
        value={[sort]}
        onValueChange={([next]) => {
          if (next === 'all' || next === 'popular' || next === 'trending') onSortChange(next);
        }}
        className="max-w-full flex-wrap"
      >
        <ToggleGroupItem value="all">{m.realm_directory_all({}, options)}</ToggleGroupItem>
        <ToggleGroupItem value="popular">{m.realm_discovery_popular({}, options)}</ToggleGroupItem>
        <ToggleGroupItem value="trending">{m.realm_discovery_trending({}, options)}</ToggleGroupItem>
      </ToggleGroup>
      {sort !== 'all' ? <p className="text-sm text-muted-foreground">{m.realm_directory_ranked({}, options)}</p> : null}
      <SearchRealmDiscovery initial={loading} locale={locale} sort={sort} />
    </div>
  );
}
