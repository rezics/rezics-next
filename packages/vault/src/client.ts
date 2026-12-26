import type {
  Attachment,
  Device,
  Directory,
  Emergency,
  EmergencyAction,
  EmergencyEvent,
  EmergencyTerms,
  Member,
} from './protocol';
import type { Profile, RecoveryInbox } from './protocol';
export * from './protocol';
export type Recipient = Pick<Profile, 'id' | 'publicKey' | 'signingKey'>;
export const itemKinds = [
  'login',
  'password',
  'identity',
  'totp',
  'recovery',
  'passkey',
  'api',
  'ssh',
  'key',
  'certificate',
  'server',
  'database',
  'website',
  'note',
  'attachment',
] as const;
export type Kind = (typeof itemKinds)[number];
export type Passkey = {
  rpId: string;
  credentialId: string;
  userHandle: string;
  privateKey: string;
};
export const categories = [
  'all',
  'logins',
  'passkeys',
  'authenticators',
  'notes',
  'identities',
  'developer',
  'files',
] as const;
export type LibraryFilter = {
  category: (typeof categories)[number];
  query?: string;
  tag?: string;
  favorite?: boolean;
  withoutPasskey?: boolean;
};
export type Scope = 'personal' | 'shared';
export type LabelKind = 'folder' | 'tag' | 'filter';
// Each edge is a separate encrypted record. Labels are addressed by ID across renames.
export type Organization = { vault: string } & (
  | { type: 'folder' | 'tag'; removed?: boolean }
  | { type: 'filter'; filter: LibraryFilter; removed?: boolean }
  | { type: 'location'; target: string; folder?: string }
  | { type: 'membership'; target: string; tag: string; active: boolean }
  | { type: 'favorite'; target: string; active: boolean }
);
export type OrganizationChange =
  | { type: LabelKind; item: string; title: string; filter?: LibraryFilter; removed?: boolean }
  | { type: 'location'; target: string; folder?: string }
  | { type: 'membership'; target: string; tag: string; active: boolean }
  | { type: 'favorite'; target: string; active: boolean };
export type Content = {
  kind: Kind | 'organization';
  organization?: Organization;
  passkey?: Passkey;
  title: string;
  // A credential keeps its own matching scope and grant even if the account
  // that groups it is hidden from this reader.
  account?: string;
  username?: string;
  secret?: string;
  url?: string;
  notes?: string;
  fields?: { name: string; value: string }[];
  links?: string[];
  otp?: { algorithm: 'SHA1' | 'SHA256' | 'SHA512'; digits: 6 | 8; period: number };
  otpSecret?: string;
  // Only the opaque ID is portable. The optional seed exists on selected
  // local entries and in editor drafts, never in a revision or summary.
  localOtp?: { id: string; seed?: string };
  file?: Attachment;
  spent?: string[];
};
export type Entry = {
  credential?: Pick<Passkey, 'rpId' | 'credentialId'>;
  moment?: Pick<Moment, 'actor' | 'recorded'> & { id?: string };
  hasSecret?: boolean;
  hasFile?: boolean;
  credentialVersion?: string;
  // Derived pointers in the encrypted local projection only.
  versionStart?: string;
  previousVersion?: string;
  redacted?: boolean;
  invalid?: boolean;
  destroyed?: boolean;
  id: string;
  item: string;
  value: Content;
  deleted: boolean;
  restoredFrom?: string;
  restoredFields?: (RestoreField | 'secret')[];
  parents: string[];
};
export type Moment = {
  id: string;
  seq: number | null;
  recorded: string;
  created: string;
  actor: string;
  device: string;
  entries: Entry[];
};
export type View = {
  directory: Directory;
  name: string;
  published?: boolean;
  queued?: number;
  latest?: string;
  total?: number;
  heads: Entry[];
  // Current owner's private records for this vault. Never part of its shared timeline.
  personal?: Entry[];
};
export type KnownDevice = Omit<Device, 'label'> & { name?: string };
export type Transfer = { phase: 'download' | 'upload'; completed: number; total: number };
export type PasswordChoice =
  | { use: 'synced'; password: string }
  | { use: 'device'; password: string; recovery: boolean; devicePassword: string };
export type State = {
  ready: boolean;
  selection?: 'managed' | 'independent' | 'local';
  managed?: boolean;
  archivePassword?: boolean;
  personal?: string;
  automaticLogin?: boolean;
  unsent: number;
  locked: boolean;
  profileLocks?: number;
  deviceLock: boolean;
  sessionLock?: boolean;
  supportsDeviceLock: boolean;
  passwordProtected: boolean;
  profileId?: string;
  profileName?: string | null;
  hasOrganizationCode?: boolean;
  publicKey?: string;
  signingKey?: string;
  device: string;
  vaults: View[];
  siteExceptions?: readonly string[] | null;
  siteBlock?: { id: string; previous?: string };
  server?: string;
  signedIn: boolean;
  setupAccount?: string;
  pairedAccount?: string;
  status: 'local' | 'syncing' | 'synced' | 'pending' | 'offline' | 'error' | 'sign-in' | 'account-paused';
  error?: string;
  lastSync?: string;
  passwordChange?: 'pending' | { review: string; syncedDeviceOnly?: boolean };
  refreshServer?: string;
  transfer?: Transfer;
  pending: number;
  devices: KnownDevice[];
  recovery?: RecoveryInbox;
  enrolled?: string;
  approvalByDevice?: boolean;
  delegation?: string;
  assistance?: { purpose: 'unlock' | 'reset'; code: string; expires: string; device: string; server: string };
  emergency?: Emergency[];
};
// A browser pairing must still belong to the initiating account when redeemed.
// Read the current subject on demand. Neither cookies nor session proofs leave the client.
export type PairingAccount = { subject: string; current: (signal?: AbortSignal) => Promise<string | null> };
export type BrowserAccount = Pick<PairingAccount, 'current'> & { server: string };

export type Edit = {
  initialFolder?: { scope: Scope; id: string };
  attachment?: File;
  item: string;
  value: Content;
  deleted?: boolean;
  parents: string[];
};
export type HistoryQuery = {
  stream?: 'accepted' | 'pending';
  item?: string;
  device?: string;
  actor?: string;
  before?: number;
  cutoff?: number;
  selected?: string;
};
export type HistoryPage = { moments: Moment[]; next?: number; selected?: Moment };
export type HistoryChoices = { actors: string[]; devices: string[] };
export type PasswordVersion = { revision: string; recorded: string; distance: number };
export type PasswordPage = { versions: PasswordVersion[]; next?: { revision: string; distance: number } };
export const restoreFields = ['title', 'notes', 'fields', 'links', 'file'] as const;
export type RestoreField = (typeof restoreFields)[number];
export type RestoreRequest =
  | { mode: 'point'; source: string; items?: string[]; removeLater?: boolean }
  | { mode: 'undo'; source: string; items?: string[] }
  | { mode: 'password'; source: string; current: string }
  | { mode: 'fields'; source: string; current: string; fields: RestoreField[] }
  | { mode: 'discard' | 'trash'; source: string; includeMethods?: boolean };
export type RestoreEffect = {
  item: string;
  versions: (Pick<Content, 'title' | 'kind' | 'username' | 'url'> & { deleted: boolean })[];
  action: 'restore' | 'trash' | 'password';
  readers: string[];
  standby: string[];
};
export type RestorePreview = {
  request: RestoreRequest;
  token: string;
  epoch: number;
  changes: RestoreEffect[];
  skipped: { item: string; title: string; reason: 'later' | 'conflict' | 'unavailable' | 'passkey' | 'read-only' }[];
};
export type BackupCheck = {
  vaults: number;
  passwordProtected: boolean;
  isolatedEdits: boolean;
};
export interface Client {
  snapshot(): State;
  subscribe(listener: () => void): () => void;
  switchProfile(selection: 'managed' | 'independent' | 'local'): Promise<void>;
  setArchivePassword(password: string): Promise<void>;
  personalDestruction(): Promise<string>;
  // returns independent recovery code, auto-unlocks. create a vault separately.
  create(password: string | null): Promise<string>;
  finishSetup(recovery: string, approver: boolean): Promise<void>;
  cancelSetup(): void;
  unlockDevice(): Promise<void>;
  useDeviceLock(currentPassword: string, recoveryCode: string): Promise<void>;
  unlock(password: string): Promise<void>;
  unlockSynced(password: string, useDevice?: boolean): Promise<void>;
  recover(code: string, newPassword: string | null): Promise<void>;
  setPassword(currentPassword: string, newPassword: string): Promise<void>;
  resolvePassword(review: string, choice: PasswordChoice): Promise<void>;
  forget(password: string): Promise<void>;
  lock(scope?: 'page' | 'profile'): Promise<void>;
  // sign in by opening returned URL in system browser, poll with finishLogin while user approves
  startLogin(
    server: string,
    purpose?: 'refresh' | 'assist' | 'restore',
    delegation?: string,
    expectedAccount?: PairingAccount,
  ): Promise<{ url: string; code: string }>;
  enroll(master: string, passphrase: string, recoveryCode?: string): Promise<void>;
  disableTrust(id: string): Promise<void>;
  approveRequest(id: string, comparison: string, passphrase: string, promote?: boolean): Promise<void>;
  denyRequest(id: string): Promise<void>;
  checkAssistance(): Promise<boolean>;
  finishAssistance(newPassword: string | null, temporary?: boolean): Promise<void>;
  cancelAssistance(): void;
  takeOver(id: string, owner: string, current: string, next: string): Promise<'reset' | 'already-reset'>;
  cancelLogin(): void;
  finishLogin(): Promise<'pending' | 'unlock' | 'connected' | 'password'>;
  disconnect(): Promise<void>;
  sync(): Promise<void>;
  audit(vault: string, after: number): Promise<AuditPage>;
  nameProfile(id: string, expected: State['profileName'], name: string): Promise<void>;
  nameDevice(id: string, name: string): Promise<void>;
  revokeDevice(id: string): Promise<void>;
  // returns destruction code exactly once
  recoverUnsent(): Promise<{ id: string; code: string }>;
  createVault(name: string): Promise<{ id: string; code: string }>;
  siteAllowed(origin: string): Promise<boolean>;
  resetUnreadableSites(): Promise<void>;
  setSiteException(origin: string, blocked: boolean): Promise<void>;
  // generated crypto.randomUUID() for new item, parents:[]; edits name observed head(s)
  save(vault: string, edits: Edit[]): Promise<void>;
  organizationDestruction(): Promise<string>;
  organize(view: View, scope: Scope, changes: OrganizationChange[]): Promise<void>;
  entries(vault: string, ids: string[]): Promise<Entry[]>;
  signPasskey(vault: string, revision: string, request: import('./passkey').PasskeyRequest): Promise<object>;
  history(vault: string, query: HistoryQuery): Promise<HistoryPage>;
  choices(vault: string): Promise<HistoryChoices>;
  at(vault: string, momentId: string): Promise<Entry[]>;
  // Disclose only change dates until a single version is explicitly selected.
  passwords(vault: string, current: string, cursor?: PasswordPage['next']): Promise<PasswordPage>;
  previewRestore(vault: string, request: RestoreRequest): Promise<RestorePreview>;
  restore(vault: string, preview: RestorePreview, publishToReaders?: boolean): Promise<void>;
  person(id: string): Promise<Recipient>;
  inviteEmergency(contact: Recipient, terms: EmergencyTerms): Promise<void>;
  emergency(row: Emergency, action: EmergencyAction, password?: string): Promise<void>;
  emergencyAudit(before?: number): Promise<EmergencyEvent[]>;
  grant(vault: string, member: Member): Promise<void>;
  revoke(vault: string, recipient: string, item: string | null): Promise<void>;
  destroy(vault: string, kind: 'revision' | 'item' | 'vault', target: string, code: string): Promise<void>;
  otp(value: Content): Promise<string>;
  attachment(file: Attachment): AsyncIterable<Uint8Array<ArrayBuffer>>;
  backup(): AsyncIterable<string>;
  backupIssue(file: File): Promise<'empty' | 'format' | 'incomplete' | undefined>;
  checkBackup(file: Blob, signal?: AbortSignal): Promise<BackupCheck>;
  // import into empty client only
  // Recovery-code import uses null for device unlock or a string for a separate password.
  importBackup(json: string | Blob, passwordOrCode: string, newPassword?: string | null): Promise<void>;
}
export type AuditPage = {
  events: {
    seq: number;
    recorded: string;
    action: string;
    actor: string;
    device: string;
    target: string | null;
    item: string | null;
  }[];
  next: number;
};
