import type { IdentityJobRef, IdentityStepName, IdentityStepProgress } from './identity-values.ts';

type LibraryDirectoryNativeLocator = Readonly<{
  partition: number;
  epoch: number;
  position: string;
  transactionId: string;
}>;
export type LibraryDirectoryInputLocator = Readonly<{
  terminal: string;
  generation: string;
  basis_version: string;
  control_partition: number;
  owner_epoch: number;
  prearm_sequence: string;
  prearm_transaction_id: string;
  prearm_epoch: number;
  prearm_position: string;
}>;

/** A continuation names the already selected directory page and its retained
 * admission. The Library port must reobserve current native custody. */
export type LibraryDirectoryTicketTurn = Readonly<{
  selection: Readonly<{
    input: LibraryDirectoryInputLocator;
    sequence: string;
    scopeDigest: string;
    jobTransactionId: string;
    seal: LibraryDirectoryNativeLocator;
  }>;
  firstApply?: LibraryDirectoryNativeLocator;
}>;

/** Semantic-owned port for one fixed identity participant. The native handle is bound by the composition root, so
 * this contract names no database client. The participant rereads its saved job, commits locally and returns
 * progress that Semantic validates and reconciles through its Store.
 */
export type IdentityParticipantStepPort<Native> = (
  native: Native,
  job: IdentityJobRef,
  libraryDirectoryTurn?: 'select-ticket' | LibraryDirectoryTicketTurn,
) => Promise<IdentityStepProgress>;

/** Fixed, versioned participant composition: exactly these two ports, with no default and no caller-selected list. */
export type IdentityEpochParticipantPorts<Native> = Readonly<{
  version: 1;
  /** Search currentness: canonical index membership for the job's originals. */
  'search-canonical-index': IdentityParticipantStepPort<Native>;
  /** Library custody: private follow counts and every canonical removal, addition or directory rekey. */
  'library-private-follow-counts': IdentityParticipantStepPort<Native>;
}>;

export const IDENTITY_EPOCH_PARTICIPANT_NAMES = ['search-canonical-index', 'library-private-follow-counts'] as const;
export type IdentityEpochParticipantName = (typeof IDENTITY_EPOCH_PARTICIPANT_NAMES)[number];

/** Locator of one committed participant step. It carries no native proof or authorization. */
export type IdentityStepReceiptLocator = Readonly<{
  job: Readonly<{ jobId: string; epoch: string }>;
  step: IdentityStepName;
  version: 1;
  native: Readonly<{ partition: number; epoch: number; position: string; transactionId: string }>;
}>;

/** The writer retains this statement selection to check against the current release before dispatch. */
export type CanonicalStatementInput = Readonly<{ keys: number; digest: string; release: string }>;

/** A committed Search directory step can ask the coordinator to run its writer owner. */
export const SEARCH_IDENTITY_WRITER_REQUEST = 'prepare-search-writer';

export const SEARCH_IDENTITY_WRITER_DISPATCH = 'dispatch-search-writer';

export const SEARCH_IDENTITY_WRITER_ACCEPT = 'accept-search-writer';
