// Keep only decisions here. The package owns its exports and Storybook owns
// the complete list of public examples, even for generic components without docgen.
export type Choice = {
  name: string;
  use: string;
  example: string;
  webSource?: string;
  /** A UI behavior demonstrated by an actual Web consumer. */
  webExample?: true;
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
        use: 'Use numbered pagination within the range a source can read directly.',
        example: 'zones-game--catalogue',
        webSource: 'search/catalogue-page-navigation.tsx',
      },
      {
        name: 'VisitedPageNavigation',
        label: 'Revisit Accounts with cursors',
        use: 'Use cursor pagination to reach visited positions and the next page.',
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
    task: 'Preview a public profile and follow',
    related: 'Read a review',
    example: 'community-reviews-review-section--reviewer',
    choices: [
      {
        name: 'ProfilePreview',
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
    related: 'Name both ends of a range',
    example: 'forms-slider--named-range',
    ui: true,
    choices: [
      {
        name: 'Slider',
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
    related: 'Try on a Subject',
    example: 'patterns-subjects-subject-rating--ready',
    choices: [
      {
        name: 'RatingSummary',
        use: 'Show a group’s score, scale and vote count.',
        example: 'forms-rating--headline-shows-population-and-count',
      },
      {
        name: 'StarRating',
        use: 'Edit a standard work rating on five stars before saving.',
        example: 'forms-rating--quarter-stars',
      },
      {
        name: 'RatingInput',
        use: 'Set or clear a vote immediately with a slider.',
        example: 'forms-rating--rate-with-one-control',
      },
    ],
  },
  {
    task: 'Read or write reviews',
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
  {
    task: 'Read a feed',
    related: 'Try on Home',
    example: 'pages-discovery-home--signed-in',
    choices: [
      {
        name: 'useContinuousList',
        label: 'Keep reading while scrolling',
        use: 'Use continuous scrolling (infinite scroll) with a stable reading position and a keyboard action at the end.',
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

// The primary component owns the story. Point secondary exports to the particular
// example that exercises them, without adding stories or new sidebar tags.
export const shownIn: Readonly<Record<string, string>> = {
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
