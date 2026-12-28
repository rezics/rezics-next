// These operations work on a projected view without opening a device, database or worker.
export { vaultStatus, type VaultStatus } from './status';
export { at, heads, safeContent, summary } from './history';
export {
  restorable,
  prepareRestore,
  previewSource,
  restoreWrites,
  discloses,
  selectableFields,
  relatedMethods,
  type RestoreSource,
} from './restore';
export { credentialVersion, indexVersion, passwordPage } from './credentials';
export { Refused } from './sync';
export { accountRoot, credentialsFor, passwordItem, credentialOrigin, matchesAccount, splitLogin } from './credentials';
export * from './organization';
export { categories, itemKinds } from './client';
export { comparisonCode } from './trusted';
