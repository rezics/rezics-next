import type { Access } from '../request/access.ts';
import type { isReactionSetEnabled } from './reactions.ts';
import type { MediaImportFetchConfig } from './media-import.ts';
import type { NativeAuthorErasureWorkflows } from './operation-contract.ts';
import type { TurnstileVerifier } from './turnstile.ts';
import type { ContentEditionConsentReader } from './edition-sale-native.ts';

/** Trusted server composition only; domain time comes from the kernel clock. */
export type ContentRuntime = Readonly<{
  interactiveStore?: import('./interactive/objects.ts').InteractiveStore;
  fileStore?: import('./files/objects.ts').FileStore;
  videoStorage?: Pick<import('./video/storage/index.ts').VideoStorage, 'head'>;
  fetchConfig?: MediaImportFetchConfig;
  /** Trusted deployment composition selects enabled kinds before the ordinary write pipeline. */
  reactionSetEnabled?: typeof isReactionSetEnabled;
  workflows?: NativeAuthorErasureWorkflows;
  anonymousVerifier?: TurnstileVerifier;
  /** Auth-owned current consent reader for edition publication restoration; absent when Auth is unconfigured. */
  readConsent?: ContentEditionConsentReader;
  /** Same mounted native evaluator, before request adapters add other actions.
   * Publisher Source restores each exact action independently; buyer reads use access. */
  editionPublisherAccess?: Access;
}>;
