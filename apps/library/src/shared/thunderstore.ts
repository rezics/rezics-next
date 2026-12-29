import type { Instance, ThunderstoreProfile, ThunderstoreSelection } from '@rezics/launcher-contract';
import type { Launcher, ThunderstoreReview } from '@rezics/launcher-core';

type Profiles = Launcher['thunderstore'];
export type LocalPackage = Awaited<ReturnType<Profiles['inspectPackages']>>[number] & { ticket: string };
export type SharedProfile = Omit<Awaited<ReturnType<Profiles['inspect']>>, 'text'> & { ticket: string };
export type SavedProfile = Awaited<ReturnType<Launcher['thunderstorePlay']['profile']>>;
export type ProfileHealth = Awaited<ReturnType<Profiles['check']>>;
export type ProfilePreview = Omit<ThunderstoreReview, 'packages' | 'importProfile'> & {
  packages: Omit<ThunderstoreReview['packages'][number], 'file'>[];
};
export type PlayReview = Awaited<ReturnType<Launcher['thunderstorePlay']['review']>>;
export type ConfigSource =
  | { kind: 'share'; ticket: string }
  | { kind: 'review'; revision: string }
  | { kind: 'saved'; key: ThunderstoreProfile; digest: string };
// No native source paths travel from the renderer to the host.
export type ProfileDraft = ThunderstoreProfile & { exportConfig: string[] } & (
    | {
        packages: { ticket: string; namespace: string; loaderRoot?: string }[];
        roots: string[];
        copyConfigFrom?: string;
      }
    | { share: string; importConfig: string[] }
  );
export interface ThunderstoreApi {
  listThunderstoreProfiles(): Promise<ThunderstoreProfile[]>;
  hasThunderstoreRecovery(id: string): Promise<boolean>;
  readThunderstoreProfile(id: string, key: ThunderstoreProfile): Promise<SavedProfile>;
  checkThunderstoreProfile(id: string, key: ThunderstoreProfile): Promise<ProfileHealth>;
  chooseThunderstorePackages(id: string): Promise<LocalPackage[]>;
  chooseThunderstoreShare(id: string): Promise<SharedProfile | null>;
  copyThunderstoreProfile(id: string, key: ThunderstoreProfile, digest: string): Promise<SharedProfile>;
  openThunderstorePackage(community: string, pin?: string): Promise<void>;
  readThunderstoreConfig(id: string, source: ConfigSource, path: string): Promise<string>;
  collectThunderstorePackages(id: string, ticket: string): Promise<string>;
  previewThunderstoreProfile(id: string, draft: ProfileDraft): Promise<ProfilePreview>;
  saveThunderstoreProfile(id: string, revision: string): Promise<ThunderstoreProfile>;
  exportThunderstoreProfile(id: string, key: ThunderstoreProfile, digest: string): Promise<boolean>;
  previewThunderstorePlay(id: string, selection: ThunderstoreSelection | null): Promise<PlayReview>;
  selectThunderstoreProfile(id: string, revision: string): Promise<Instance | null>;
  recoverThunderstore(id: string): Promise<boolean>;
  discardThunderstoreDraft(id: string, reviewOnly?: string): Promise<void>;
}
