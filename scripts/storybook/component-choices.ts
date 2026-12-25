// Keep only decisions here. The package owns its exports and Storybook owns
// the complete list of public examples, even for generic components without docgen.
export type Choice = {
  name: string;
  use: string;
  example: string;
  webSource?: string;
  label?: string;
};

type Decision = { task: string; related: string; example: string; ui?: boolean; choices: [Choice, Choice] };

export const decisions: Decision[] = [
  {
    task: 'Choose a list layout',
    related: 'Try in Collections',
    example: 'pages-collections-showcase--books',
    choices: [
      {
        name: 'LayoutSelect',
        use: 'Let readers switch between the views a page supports.',
        example: 'data-display-shelves-layout-select--collection-layout',
      },
      {
        name: 'MemberReadingItem',
        label: 'Inspect a grid member',
        use: 'Show a collection in a list or grid with Inspect on each entry.',
        example: 'data-display-list-presentation--collection-reading-grid',
      },
    ],
  },
  {
    task: 'Choose a pager',
    related: 'Pagination markup',
    ui: true,
    example: 'navigation-pagination--default',
    choices: [
      {
        name: 'CataloguePageNavigation',
        label: 'Jump to a page in Games',
        use: 'Jump to any page when the source knows the count.',
        example: 'zones-game--catalogue',
        webSource: 'search/catalogue-page-navigation.tsx',
      },
      {
        name: 'VisitedPageNavigation',
        label: 'Revisit Accounts with cursors',
        use: 'Use cursor links for visited pages and the next available page.',
        example: 'pages-account-management-accounts--return-to-second-page',
        webSource: 'search/visited-page-navigation.tsx',
      },
    ],
  },
  {
    task: 'Present results',
    related: 'Compare in Search',
    example: 'pages-discovery-search--same-title',
    choices: [
      {
        name: 'ContentItem',
        use: 'Link a feed title and keep row actions independent.',
        example: 'data-display-content-item--composed',
      },
      {
        name: 'SearchResultRow',
        use: 'Show why a search result matched, including credits.',
        example: 'data-display-search-result--with-match-and-credit',
      },
    ],
  },
  {
    task: 'Show account identity',
    related: 'See in Inbox',
    example: 'pages-account-inbox--mixed',
    choices: [
      {
        name: 'AccountAvatar',
        use: 'Put a decorative monogram beside a visible name.',
        example: 'media-account-avatar--account-identities',
      },
      {
        name: 'ResourcePreview',
        use: 'Offer more context on an existing profile link.',
        example: 'overlays-resource-preview--account',
      },
    ],
  },
  {
    task: 'Display or change a rating',
    related: 'Try on a Subject',
    example: 'patterns-subjects-subject-rating--ready',
    choices: [
      {
        name: 'RatingSummary',
        use: 'Show a group’s score, scale and vote count.',
        example: 'forms-rating--headline-shows-population-and-count',
      },
      {
        name: 'RatingInput',
        use: 'Let one person set or clear their own vote.',
        example: 'forms-rating--rate-with-one-control',
      },
    ],
  },
  {
    task: 'Offer actions',
    related: 'Try on Home',
    example: 'pages-discovery-home--signed-in',
    choices: [
      { name: 'Button', use: 'Give a frequent command a visible label.', example: 'actions-button--variants' },
      {
        name: 'ContentActions',
        use: 'Group secondary actions such as sharing and reporting.',
        example: 'actions-content-actions--menu-open',
      },
    ],
  },
];
