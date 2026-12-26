export type DeletedContributionAttribution = { readonly displayName: 'Deleted account' | 'Deleted organization'; };
export type LiveContributionAttribution = { readonly id: string; readonly kind: 'actor' | 'organization'; readonly displayName: string | null; };
export type PreferencePageKind = { kind: import('./notification-kinds.ts').NotificationKind; optional: boolean; default: boolean; enabled: boolean; };
export type PreferencePageAction = { name: import('./preferences.ts').PreferencePageActionName; expectedVersion: number; };
export type Actor = import('../request/access.ts').AccountActor | { kind: 'anonymous'; };
export type ContributionAttribution = DeletedContributionAttribution | LiveContributionAttribution | null;
export type GrantSubject = Readonly<{ readonly kind: 'active_accounts'; }> | Readonly<{ kind: 'account'; id: string; }> | Readonly<{ kind: 'organization'; id: string; role: 'owner' | 'member'; }> | Readonly<{ kind: 'realm'; id: string; role: 'owner' | 'member'; }>;
