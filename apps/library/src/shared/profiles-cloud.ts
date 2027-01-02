import type { ApplicationDataValues as Values } from '@rezics/client';

export type Profile = Values['profile'];
export type Collection = Values['collection'];
export type Manifest = Values['mods'];
export type Journal = Values['journal'];
export type ProfileIndex = {
  nativeScope?: string;
  profiles: { id: string; value: Profile }[];
  collections: { id: string; local: string | null; remote: string | null }[];
  links: { instanceId: string; profileId: string }[];
  loaders: { id: string; title: string }[];
};

export type ProfileSelection =
  | { kind: 'profile'; instanceId: string; id: string; draft?: Pick<Profile, 'label' | 'edition' | 'patch'> }
  | { kind: 'collection'; id: string }
  | { kind: 'journal'; instanceId: string; id: string; routes: boolean; notes: boolean }
  | { kind: 'mods'; instanceId: string; id: string; loader: string };

export type ProfileChoice = 'push' | 'pull' | 'remove' | 'link' | 'unlink' | 'adjust' | 'collect';
export type ProfileReview = {
  key: string;
  id: string;
  revision: number;
  choices: ProfileChoice[];
  warnings: string[];
  profile?: Profile;
} & (
  | { kind: 'profile'; local: Profile | null; remote: Profile | null; target: string }
  | { kind: 'collection'; local: Collection | null; remote: Collection | null }
  | { kind: 'journal'; local: Journal; remote: Journal | null; routes: boolean; notes: boolean }
  | { kind: 'mods'; local: Manifest | null; remote: Manifest | null; adjustment: string | null; requested: number }
);

export interface CloudApi {
  listPortableProfiles(accountId: string, instanceId: string | null): Promise<ProfileIndex>;
  reviewPortableProfile(accountId: string, selection: ProfileSelection): Promise<ProfileReview>;
  applyPortableProfile(accountId: string, key: string, choice: ProfileChoice): Promise<string | { job: string }>;
}

export const cloudCommands = ['listPortableProfiles', 'reviewPortableProfile', 'applyPortableProfile'] as const;
