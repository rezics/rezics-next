import type { ReactNode } from 'react';
import type { SuggestionResult } from './suggestion-page';
import type { HeaderSuggestionLoader } from './suggestions';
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

/** A primary list owns its query grammar and submission, including empty text for clear. */
export type ListSearch = Readonly<{
  placeholder?: string;
  /** A short prompt when the full matching rule appears in the expanded panel. */
  compactPlaceholder?: string;
  /** A draft of another type keeps the keyword but cannot use the current catalogue's filters. */
  catalogue?: boolean | 'draft';
  /** A list may offer its own matching rule while composing, in place of the expanded text hint. */
  matchControl?: ReactNode;
  onCancelDraft?(): void;
  label: string;
  scopeLabel?: string;
  clearLabel?: string;
  disabled?: boolean;
  spellCheck?: boolean;
  query: string;
  maxLength?: number;
  /** A private in-place search. Submit keeps the panel open. Dismissal clears its draft. */
  results?: {
    content: ReactNode;
    describedBy?: string;
    invalid?: boolean;
    readOnly?: boolean;
  };
  /** An explicit public Subject lookup. All other lists keep their drafts on the page. */
  subjects?: {
    load: HeaderSuggestionLoader;
    /** When present, keep this draft out of public suggestions and label the page-owned submit action. */
    localAction?(query: string): string | undefined;
    select(hit: SuggestionResult['subjects'][number], types: SuggestionResult['types']): void;
  };
  /** Native validation for lookups with an exact syntax, such as a report ID. */
  pattern?: string;
  /** Route-owned query identity when presentation changes also update the address. */
  draftKey?: string;
  /** Each selection stays on the list's own route. Active entries remove just that condition. */
  conditions?: readonly Readonly<{
    id: string;
    label: string;
    active: boolean;
    onSelect(query: string): void;
  }>[];
  /** Mirror unsubmitted text into a page's separate criteria form. Leaving the scope restores committed text. */
  onDraftChange?(query: string, input: HTMLInputElement | null): void;
  onSubmit(query: string): void;
}>;
export type HeaderSearchPreset = Readonly<{
  list?: ListSearch;
  scope?: SearchScope;
  params?: SearchParams;
  pages?: readonly HeaderSearchPage[];
  /** An embedded results view reads its committed query from the current URL. */
  committed?: boolean;
  /** The page can retire this admission before its next render commits. */
  isCurrent?: () => boolean;
}>;

/** A workspace can also offer exact lookups outside its active list. These start empty. */
export type SearchLookup = Pick<
  ListSearch,
  'label' | 'scopeLabel' | 'placeholder' | 'pattern' | 'maxLength' | 'onSubmit'
> & { id: string };
