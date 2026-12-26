import type { Instance, ThunderstoreProfile, ThunderstoreSelection } from '@rezics/launcher-contract';
import type { Launcher, ThunderstoreReview } from '@rezics/launcher-core';

type Profiles = Launcher['thunderstore'];
export type LocalPackage = Awaited<ReturnType<Profiles['inspectPackages']>>[number] & { ticket: string };
export type SharedProfile = Omit<Awaited<ReturnType<Profiles['inspect']>>, 'text'> & { ticket: string };
export type SavedProfile = Awaited<ReturnType<Launcher['thunderstorePlay']['profile']>>;
export type ProfileHealth = Awaited<ReturnType<Profiles['check']>>;
export type PlayReview = Awaited<ReturnType<Launcher['thunderstorePlay']['review']>>;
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
  readThunderstoreConfig(id: string, ticket: string, path: string): Promise<string>;
  collectThunderstorePackages(id: string, ticket: string): Promise<string>;
  previewThunderstoreProfile(id: string, draft: ProfileDraft): Promise<ThunderstoreReview>;
  saveThunderstoreProfile(id: string, revision: string): Promise<ThunderstoreProfile>;
  exportThunderstoreProfile(key: ThunderstoreProfile, digest: string): Promise<boolean>;
  previewThunderstorePlay(id: string, selection: ThunderstoreSelection | null): Promise<PlayReview>;
  selectThunderstoreProfile(id: string, revision: string): Promise<Instance | null>;
  recoverThunderstore(id: string): Promise<boolean>;
  discardThunderstoreDraft(id: string): Promise<void>;
}
