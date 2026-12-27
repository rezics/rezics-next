export type PublicIdentity = DeletedPublicIdentity | PublicIdentityFields;
export type PublicHandleIdentity = PublicIdentityFields & { movedTo?: string; subject: PublicSubject | null; verified: boolean; };
export type PublicAccountProfile = PublicIdentityFields & { movedTo?: string; reportProfileVersion?: string; bio: string | null; links: AccountLink[]; avatar: import('./contract/index.ts').AvatarSummary | null; publicViews: AccountPublicViews; speakersListed?: boolean; subject: PublicSubject | null; verified: boolean; };
export type DeletedPublicIdentity = { id: string; kind: 'actor' | 'organization'; state: 'deleted'; };
export type PublicIdentityFields = { id: string; kind: 'actor' | 'organization'; handle: string | null; displayName: string | null; state: 'active'; automated: boolean; operatorId: string | null; };
export type PublicSubject = { id: string; label: string; type: string; };
export type AccountLink = { label: string; url: string; };
export type AccountPublicViews = Readonly<{ posts: boolean; reviews: boolean; collections: boolean; }> & { realms: boolean; };
