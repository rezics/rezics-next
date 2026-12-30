import { type HistoryComposition } from '../contract/index.ts';

// A command-only process installs the same serialization, scope, receipt and custody guards.
// Full History operations continue to require the complete installed composition.
type CommandHistory = Pick<
  HistoryComposition,
  | 'declareCommandHistory'
  | 'declareEventHistory'
  | 'bindCommandHistoryEvidence'
  | 'commandHistoryIdentityAccounts'
  | 'commandHistoryKind'
  | 'validateCommandHistory'
  | 'validateCommandHistoryScope'
  | 'recordCommandHistory'
  | 'releaseCommandHistory'
  | 'commandRecordSources'
  | 'finalizeCommandRecordSources'
  | 'hasCommandRecordSourceSet'
  | 'guardHistoryAccounts'
  | 'commandAgentIdentitySource'
  | 'beginAgentIdentitySerialization'
  | 'releaseAgentIdentityInventory'
>;
let installed: HistoryComposition | undefined;
let commands: CommandHistory | undefined;

export function installCommandHistory(composition: CommandHistory): void {
  if (installed) throw new Error('Full History already installed');
  commands = composition;
}

export function commandHistoryComposition(): CommandHistory {
  return installed ?? commands ?? historyComposition();
}

/** Installed once by the process composition root before History is used. Replaces any earlier install. */
export function installHistoryComposition(composition: HistoryComposition): void {
  installed = composition;
}

/** The installed native composition. Nothing is substituted when it is absent. */
export function historyComposition(): HistoryComposition {
  if (!installed) throw new Error('History composition is not installed');
  return installed;
}
