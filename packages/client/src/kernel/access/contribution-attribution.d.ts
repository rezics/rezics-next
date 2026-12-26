export type ContributionAttribution = import('./index.ts').DeletedContributionAttribution | import('./index.ts').LiveContributionAttribution | null;
export type DeletedContributionAttribution = { readonly displayName: 'Deleted account' | 'Deleted organization'; };
export type LiveContributionAttribution = { readonly id: string; readonly kind: 'actor' | 'organization'; readonly displayName: string | null; };
