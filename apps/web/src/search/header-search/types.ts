import type { SearchParams } from '../search-params';

export type SearchScopeKind = 'Library' | 'Collection' | 'Realm' | 'Zone' | 'Agent';

/** A removable context label; a scoped route must be provided before submitting within it. */
export type SearchScope = {
  kind: SearchScopeKind;
  id: string;
  name: string;
  image?: string;
  /** Localized route that already enforces this scope. Without it, scoped submission stays unavailable. */
  searchAction?: string;
};

export type HeaderSearchPage = Readonly<{ href: string; label: string }>;

/** One current page's initial search intent in the ordinary Search URL grammar. */
export type HeaderSearchPreset = Readonly<{
  scope?: SearchScope;
  params?: SearchParams;
  pages?: readonly HeaderSearchPage[];
  /** An embedded results view reads its committed query from the current URL. */
  committed?: boolean;
  /** The page can retire this admission before its next render commits. */
  isCurrent?: () => boolean;
}>;
