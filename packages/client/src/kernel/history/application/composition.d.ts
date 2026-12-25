import { type HistoryComposition } from '../contract/index.ts';
type CommandHistory = Pick<HistoryComposition, 'declareCommandHistory' | 'bindCommandHistoryEvidence' | 'commandHistoryIdentityAccounts' | 'commandHistoryKind' | 'validateCommandHistory' | 'validateCommandHistoryScope' | 'recordCommandHistory' | 'releaseCommandHistory' | 'commandRecordSources' | 'finalizeCommandRecordSources' | 'hasCommandRecordSourceSet' | 'guardHistoryAccounts' | 'commandAgentIdentitySource' | 'beginAgentIdentitySerialization' | 'releaseAgentIdentityInventory'>;
export declare function installCommandHistory(composition: CommandHistory): void;
export declare function commandHistoryComposition(): CommandHistory;
/** Installed once by the process composition root before History is used. Replaces any earlier install. */
export declare function installHistoryComposition(composition: HistoryComposition): void;
/** The installed native composition. Nothing is substituted when it is absent. */
export declare function historyComposition(): HistoryComposition;
export {};
