// Keep only decisions here. The package owns its exports and Storybook owns
// the complete list of public examples, even for generic components without docgen.
export type Choice = {
  name: string;
  use: string;
  example: string;
  label?: string;
} & (
  | { webSource: string; caller?: never; webExample?: never }
  | { webSource?: never; caller: string; webExample?: true }
  // A package example without a product caller must say so explicitly.
  | { webSource?: never; caller: null; webExample?: never }
);

export type Decision = {
  task: string;
  terms?: string[];
  rule: `${string}.md#${string}`;
  related: string;
  example: string;
  ui?: boolean;
  choices: [Choice, Choice, ...Choice[]];
};

export const decisions: Decision[] = [
  {
    task: 'Select a value or run a command',
    terms: [
      'select',
      'native select',
      'dropdown',
      'fixed choice',
      'form field',
      'selector',
      'select field',
      'options',
      'choose one',
      'locale',
      'language',
      'listbox',
      'selecter',
      '<select>',
      '@rezics/ui/shadcn/select',
      '@rezics/ui/shadcn/native-select',
    ],
    rule: 'packages/ui/README.md#fixed-choices',
    related: 'Inspect the Select parts',
    ui: true,
    example: 'forms-select--default',
    choices: [
      {
        name: 'ChoiceField',
        use: 'Keep one value from a fixed list. Supply a label and items. Use an empty string for a clearable choice.',
        example: 'forms-choice-field--default',
        caller: 'apps/web/src/feeds/editor.tsx',
      },
      {
        name: 'Menu',
        use: 'Offer commands or destinations, such as pinning a feed. Keep a single frequent command visible as a button.',
        example: 'overlays-menu--plain-entries',
        caller: 'apps/web/src/shell/sidebar-customizer.tsx',
      },
    ],
  },
  {
    task: 'Find a choice by typing',
    terms: [
      'select',
      'dropdown',
      'picker',
      'search field',
      'searchable select',
      'autocomplete',
      'subject search',
      'search options',
      'long list',
    ],
    rule: 'packages/ui/README.md#entity-picker',
    related: 'Compare same-name results',
    ui: true,
    example: 'forms-entity-picker--same-title',
    choices: [
      {
        name: 'Combobox',
        use: 'Filter suggestions or choose an edition by typing. Keep the displayed label separate from the submitted value.',
        example: 'forms-combobox--default',
        caller: 'apps/web/src/library/copy-edition-picker.tsx',
      },
      {
        name: 'EntityPicker',
        use: 'Look up an exact Subject or page through matches beyond the suggestions. Distinguish namesakes and discard stale searches.',
        example: 'forms-entity-picker--search-as-you-type',
        caller: 'apps/web/src/threads/discussion-subjects.tsx',
      },
    ],
  },
  {
    task: 'Toggle a form option',
    terms: ['checkbox', 'check box', 'before hydration'],
    rule: 'packages/ui/README.md#choice-controls',
    related: 'Try long labels',
    ui: true,
    example: 'forms-checkbox--long-and-cjk-labels',
    choices: [
      {
        name: 'Checkbox',
        use: 'Let a person turn a setting on or off or include an item in a set.',
        example: 'forms-checkbox--default',
        caller: 'apps/web/src/feeds/editor.tsx',
      },
      {
        name: 'NativeCheckbox',
        use: 'Keep a server-rendered form operable while scripts load.',
        example: 'forms-native-checkbox--comparison',
        caller: 'apps/web/src/search/refinement/refinement.tsx',
      },
    ],
  },
  {
    task: 'Edit in a dialog',
    terms: ['modal', 'sheet', 'mobile form', 'phone dialog', 'overlay'],
    rule: 'packages/ui/README.md#dialogs-and-sheets',
    related: 'Try long translated content',
    ui: true,
    example: 'overlays-responsive-dialog--long-copy-form',
    choices: [
      {
        name: 'ResponsiveDialog',
        use: 'Keep one draft and focus as the desktop dialog becomes a phone sheet.',
        example: 'overlays-responsive-dialog--draft',
        caller: 'apps/web/src/library/collections/reader/collection-filters.tsx',
      },
      {
        name: 'Dialog',
        use: 'Keep a centered overlay at both widths when the content needs that placement.',
        example: 'overlays-dialog--default',
        caller: 'apps/web/src/threads/wide-document-inspector.tsx',
      },
    ],
  },
  {
    task: 'Expand details or open a panel',
    terms: [
      'disclosure',
      'inline expansion',
      'show more',
      'read more',
      'excerpt',
      '折叠',
      '摺疊',
      'local row',
      'accordion',
      'details',
      'summary',
      'popover',
      '展开',
      '独占一行',
      '局部一行',
      '展開',
      '獨佔一行',
    ],
    rule: 'docs/design/components.md#expanding-in-place',
    related: 'Choose a question from Reviews',
    example: 'book-works-ratings-and-reviews--advanced-ratings',
    choices: [
      {
        name: 'Menu',
        use: 'Open options beside other actions without moving them.',
        example: 'overlays-menu--custom-list',
        caller: 'apps/web/src/shell/sidebar-customizer.tsx',
      },
      {
        name: 'ResponsiveDialog',
        use: 'Keep search and navigation available during a longer task. Let the results scroll inside the panel.',
        example: 'overlays-responsive-dialog--draft',
        caller: 'apps/web/src/features/pages/advanced-ratings.tsx',
      },
      {
        name: 'ActionDisclosure',
        use: 'Open an inline form with a button and keep the draft on close. The action needs its own row.',
        example: 'layout-inline-disclosure--edit-credit',
        caller: 'apps/web/src/economy/asset-shop-submissions.tsx',
      },
      {
        name: 'DisclosureSection',
        use: 'Reveal related content under its own title. Keep a count or current value visible as the hint.',
        example: 'layout-inline-disclosure--sections',
        caller: 'apps/web/src/studio/video/workspace.tsx',
      },
      {
        name: 'NativeDisclosure',
        use: 'Offer a compact supporting detail on its own row. Leave short facts in the reading flow.',
        example: 'layout-inline-disclosure--sections',
        caller: 'apps/web/src/features/pages/overview.tsx',
      },
      {
        name: 'NativeTextDisclosure',
        use: 'Let people select the excerpt and expand the full text with a separate control.',
        example: 'layout-inline-disclosure--reading-preview',
        caller: 'apps/web/src/threads/thread-link-editor.tsx',
      },
      {
        name: 'ExpandableContent',
        use: 'Open a plain text excerpt from anywhere in the preview. Close only with Show less after the full content.',
        example: 'layout-inline-disclosure--expandable-excerpt',
        caller: 'apps/web/src/video/description.tsx',
      },
    ],
  },
  {
    task: 'Choose a toolbar',
    terms: ['toolbar', 'list controls', 'command bar', 'document actions', 'bulk actions', 'selection'],
    rule: 'packages/ui/README.md#toolbars',
    related: 'Try the Library',
    example: 'pages-library-entries--mixed-shelf',
    choices: [
      {
        name: 'ListToolbar',
        use: 'Keep the result scope, filters, order, view and selection command together.',
        caller: 'apps/web/src/library/shelf/entries-page.tsx',
        example: 'actions-toolbars--organize-books',
      },
      {
        name: 'ActionBar',
        use: 'Show the active document and save state beside Preview, History and the primary command.',
        caller: 'apps/web/src/studio/manuscript-editor.tsx',
        example: 'actions-toolbars--chapter-actions',
      },
      {
        name: 'SelectableListRow',
        use: 'Select a range or the current page and keep each row’s secondary action independent.',
        caller: 'apps/web/src/drive/files.tsx',
        example: 'data-display-selectable-list--page-selection',
      },
      {
        name: 'SelectionBar',
        use: 'Keep the selected count, primary action and exit available while scrolling or resizing.',
        caller: 'apps/web/src/library/shelf/shelf-view.tsx',
        example: 'actions-shelf-selection--selection',
      },
      {
        name: 'ToolbarButton',
        use: 'Give a command or menu trigger a visible label and a compact icon in narrow panes.',
        caller: 'apps/web/src/templates/gallery.tsx',
        example: 'actions-toolbars--chapter-actions',
      },
    ],
  },
  {
    task: 'Sort results',
    terms: ['sort', 'sort by', 'sorting', 'sort order', 'direction', 'group by', 'order by'],
    rule: 'packages/ui/docs/lists.md#order-and-view',
    related: 'Try a shelf with several pages',
    example: 'pages-library-entries--member-large',
    choices: [
      {
        name: 'SortMenu',
        use: 'Anchor immediate choices to the current value at every width. Offer direction or grouping only where supported.',
        caller: 'apps/web/src/library/shelf/entries-current.tsx',
        example: 'actions-toolbars--sort-and-group',
      },
      {
        name: 'SortSelector',
        use: 'Keep route links and presets in one anchored menu. Show the current choice and a chevron.',
        caller: 'apps/web/src/threads/discussion-sort.tsx',
        example: 'data-display-sort-selector--comments',
      },
      {
        name: 'SearchSort',
        use: 'Follow a complete order directly. Require Apply only when choosing a rating population.',
        webSource: 'search/sort.tsx',
        example: 'pages-discovery-search--sort-navigation',
      },
    ],
  },
  {
    task: 'Choose a list layout',
    terms: ['list layout', 'view', 'view menu', 'cover size', 'grid', 'list', 'view pair'],
    rule: 'packages/ui/README.md#list-presentation',
    related: 'Try in Collections',
    example: 'pages-collections-showcase--books',
    choices: [
      {
        name: 'ViewMenu',
        caller: 'apps/web/src/library/shelf/entries-current.tsx',
        use: 'Choose one of several presentations directly. Group independent display settings under Show.',
        example: 'data-display-shelf-page--configurable',
      },
      {
        name: 'ViewPair',
        caller: 'apps/web/src/library/collections/reader/collection-reading-toolbar.tsx',
        use: 'Switch directly between two views of the same results.',
        example: 'data-display-shelves-view-pair--collection-layout',
      },
      {
        name: 'MemberReadingItem',
        caller: 'apps/web/src/library/collections/reader/collection-reading.tsx',
        label: 'Inspect a grid member',
        use: 'Show a collection in a list or grid with Inspect on each entry.',
        example: 'data-display-list-presentation--collection-reading-grid',
      },
    ],
  },
  {
    task: 'Browse a Library sidebar',
    terms: ['library rail', 'library sidebar', 'collection disclosure', 'source list'],
    rule: 'packages/ui/README.md#library-navigation',
    related: 'Inspect a collection without leaving the shelf',
    example: 'pages-library-entries--mixed-shelf',
    choices: [
      {
        name: 'LibraryRailGroup',
        caller: 'apps/web/src/library/workspace/collection-rail.tsx',
        use: 'Open a Collection by its name and disclose members independently.',
        example: 'data-display-shelves-library-rail--browse-collection',
      },
      {
        name: 'LibraryRailItem',
        caller: 'apps/web/src/library/shelf/received-entry-reading/source-list.tsx',
        use: 'Keep the current row, visual, secondary label and commands together in the source list.',
        example: 'data-display-shelves-library-rail--browse-collection',
      },
    ],
  },
  {
    task: 'Choose a pager',
    terms: ['pagination', 'cursor', 'page jump', 'page navigation', 'next page', 'load more'],
    rule: 'docs/design/lists.md#moving-through-a-list',
    related: 'Pagination markup',
    ui: true,
    example: 'navigation-pagination--default',
    choices: [
      {
        name: 'CataloguePageNavigation',
        label: 'Jump to a page in Games',
        use: 'Compare results by page. Offer a direct jump only within the range a source can read independently.',
        example: 'zones-game--catalogue',
        webSource: 'search/catalogue-page-navigation.tsx',
      },
      {
        name: 'VisitedPageNavigation',
        label: 'Revisit Accounts with cursors',
        use: 'Revisit known positions and reach the next page when the source only supplies a cursor.',
        example: 'pages-account-management-accounts--return-to-second-page',
        webSource: 'search/visited-page-navigation.tsx',
      },
    ],
  },
  {
    task: 'Present results',
    rule: 'packages/ui/README.md#content-items',
    related: 'Compare in Search',
    example: 'pages-discovery-search--same-title',
    choices: [
      {
        name: 'ContentItem',
        caller: 'apps/web/src/library/continue/continue.tsx',
        use: 'Link an item with a separate reading position, progress or editing controls.',
        example: 'data-display-content-item--composed',
      },
      {
        name: 'FeedCard',
        caller: 'apps/web/src/search/results.tsx',
        use: 'Present a Feed item or the same result in Search and catalogues. Keep credits, match evidence and commands independent.',
        example: 'data-display-feed-card--with-match-and-credit',
      },
    ],
  },
  {
    task: 'Show account identity',
    rule: 'packages/ui/README.md#identity-and-disclosure',
    related: 'See in Inbox',
    example: 'pages-account-inbox--mixed',
    choices: [
      {
        name: 'AccountAvatar',
        caller: 'apps/web/src/accounts/account-picker.tsx',
        use: 'Put a decorative monogram beside a visible name.',
        example: 'media-account-avatar--account-identities',
      },
      {
        name: 'ResourcePreview',
        caller: 'apps/web/src/shell/path-link.tsx',
        use: 'Offer more context on an existing profile link.',
        example: 'overlays-resource-preview--account',
      },
    ],
  },
  {
    task: 'Preview a public profile and follow',
    rule: 'packages/ui/README.md#identity-and-disclosure',
    related: 'Read a review',
    example: 'community-reviews-review-section--reviewer',
    choices: [
      {
        name: 'ProfilePreview',
        caller: 'apps/web/src/features/pages/author-preview.tsx',
        use: 'Attach an interactive preview to a profile link.',
        example: 'community-profiles-profile-card--on-hover-or-focus',
        webExample: true,
      },
      {
        name: 'ProfileCard',
        use: 'Present published artwork, identity, biography and actions.',
        example: 'community-profiles-profile-card--complete',
        webSource: 'accounts/preview/profile-card.tsx',
      },
    ],
  },
  {
    task: 'Adjust a value with a slider',
    rule: 'packages/ui/README.md#bounded-values',
    related: 'Name both ends of a range',
    example: 'forms-slider--named-range',
    ui: true,
    choices: [
      {
        name: 'Slider',
        caller: 'apps/web/src/settings/profile-avatar-crop.tsx',
        label: 'Zoom an avatar crop',
        use: 'Show the current value and update a preview as the slider moves.',
        example: 'forms-slider--default',
      },
      {
        name: 'ProfileAvatarCrop',
        label: 'Choose a PNG or JPEG in Profile',
        use: 'Choose a PNG or JPEG in Profile to adjust avatar position and zoom before uploading.',
        example: 'pages-account-settings--profile-workspace',
        webSource: 'settings/profile-avatar-crop.tsx',
      },
    ],
  },
  {
    task: 'Display or change a rating',
    rule: 'docs/capabilities/catalogue/scores.md#scores-on-pages',
    related: 'Try on a Subject',
    example: 'patterns-subjects-subject-rating--ready',
    choices: [
      {
        name: 'RatingSummary',
        caller: null,
        use: 'Show a group’s score, scale and vote count.',
        example: 'forms-rating--headline-shows-population-and-count',
      },
      {
        name: 'StarRating',
        caller: 'apps/web/src/features/pages/rating-control-view.tsx',
        use: 'Edit a standard work rating on five stars before saving.',
        example: 'forms-rating--quarter-stars',
      },
      {
        name: 'RatingInput',
        caller: null,
        use: 'Set or clear a vote immediately with a slider.',
        example: 'forms-rating--rate-with-one-control',
      },
    ],
  },
  {
    task: 'Read or write reviews',
    terms: ['review', 'reviews', 'review list'],
    rule: 'docs/capabilities/catalogue/community.md#browse-and-narrow-reviews',
    related: 'Inspect the rating distribution',
    example: 'forms-rating--at-threshold-shows-distribution',
    ui: true,
    choices: [
      {
        name: 'ReviewSection',
        label: 'Browse reviews on a work',
        use: 'Combine ratings, themes, summary, filters and published reviews with one route to write.',
        example: 'community-reviews-review-section--overview',
        webSource: 'features/pages/review-section.tsx',
      },
      {
        name: 'NewThreadComposition',
        label: 'Compose a review',
        use: 'Open the review editor for the selected work and place. Choose themes and which scores to cite.',
        example: 'book-works-review-composer--write-a-review',
        webSource: 'threads/new-thread-composition.tsx',
      },
    ],
  },
  {
    task: 'Offer actions',
    terms: ['more', 'menu', 'more actions', 'ellipsis', 'overflow menu', 'copy link', 'secondary actions'],
    rule: 'packages/ui/README.md#menu',
    related: 'Try on Home',
    example: 'pages-discovery-home--signed-in',
    choices: [
      {
        name: 'Button',
        use: 'Give a frequent command a visible label.',
        example: 'actions-button--variants',
        caller: 'apps/web/src/threads/thread-activity/view.tsx',
      },
      {
        name: 'ContentActionMenu',
        use: 'Put custom commands and links behind a compact More button. Give repeated buttons a content title.',
        example: 'actions-content-actions--custom-commands',
        caller: 'apps/web/src/threads/thread-activity/view.tsx',
      },
      {
        name: 'ContentActions',
        use: 'Use the standard copy, report or owner commands with their dialogs.',
        example: 'actions-content-actions--menu-open',
        caller: 'apps/web/src/report/content-actions.tsx',
      },
    ],
  },
  {
    task: 'Read a feed',
    terms: ['infinite scroll', 'continuous list', 'feed browsing', 'load more', 'next page', 'cursor'],
    rule: 'docs/design/lists.md#moving-through-a-list',
    related: 'Try on Home',
    example: 'pages-discovery-home--signed-in',
    choices: [
      {
        name: 'useContinuousList',
        caller: 'apps/web/src/features/feed/home-feed.tsx',
        label: 'Keep reading while scrolling',
        use: 'Keep reading as the next items load automatically. Preserve the current position and a keyboard action to continue.',
        example: 'pages-discovery-home--continuous',
        webExample: true,
      },
      {
        name: 'useFeedBrowsing',
        label: 'Choose a browsing mode in Display',
        use: 'Share a browser preference for pagination or continuous scrolling across activity feeds.',
        example: 'pages-account-settings--display',
        webSource: 'features/feed/browsing.ts',
      },
    ],
  },
];

function searchKey(text: string) {
  return text.toLowerCase().replace(/[\s-]/g, '');
}

export function matches(text: string, words: string[]) {
  const key = searchKey(text);
  return words.every((word) => key.includes(searchKey(word)));
}

/** An exact task, synonym or component name beats mentions in unrelated examples. */
export function findDecisions(words: string[], entries?: (decision: Decision) => string[]) {
  if (!words.length) return decisions;
  const query = searchKey(words.join(' '));
  const exact: Decision[] = [];
  const named: Decision[] = [];
  const other: Decision[] = [];
  for (const decision of decisions) {
    const { task, terms = [], choices, related } = decision;
    const names = [task, ...terms, ...choices.map(({ name }) => name), ...(entries?.(decision) ?? [])];
    if (names.some((name) => searchKey(name) === query)) exact.push(decision);
    else if (matches(names.join(' '), words)) named.push(decision);
    else {
      const description = choices.flatMap(({ label, use, webSource }) => [label, use, webSource]);
      if (matches([...names, related, ...description].join(' '), words)) other.push(decision);
    }
  }
  return exact.length ? exact : [...named, ...other];
}

// The primary component owns the story. Point secondary exports to the particular
// example that exercises them, without adding stories or new sidebar tags.
export const shownIn: Readonly<Record<string, string>> = {
  '@rezics/ui/library-rail': 'data-display-shelves-library-rail--browse-collection',
  '@rezics/ui/view-menu': 'data-display-shelves-view-pair--collection-layout',
  '@rezics/ui/short-identifier': 'design-foundations-overview--edition-identifiers',
  '@rezics/ui/choice-controls': 'design-foundations-overview--foundations',
  '@rezics/ui/star-rating': 'forms-rating--quarter-stars',
  '@rezics/ui/rating-bands': 'forms-rating--at-threshold-shows-distribution',
  '@rezics/ui/cover-viewer': 'media-cover--credit-viewer',
  '@rezics/ui/cover-credit': 'media-cover--credit-viewer',
  '@rezics/ui/hooks/use-selection': 'actions-shelf-selection--selection',
  '@rezics/ui/inline-spoiler-blur': 'layout-spoiler-blur--inline',
  '@rezics/ui/rezics-mark': 'navigation-platform-bar--browser',
};
