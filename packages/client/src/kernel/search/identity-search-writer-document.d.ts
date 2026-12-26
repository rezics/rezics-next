import { type CommandTransaction } from '../command/command.ts';
import type { Partition } from '../partition/partition.ts';
import { identityErasureRoles } from '../semantic/erasure-producer.ts';
import type { IdentityJobRef, IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { type CanonicalStatementInput } from '../semantic/identity-search-index-statements.ts';
import { type IndexAction, type SubjectDocument } from './document.ts';
import type { SearchReceivingConfiguration } from './identity-receiving-native.ts';
import { type IndexedSubject } from './source.ts';
export declare function verifyCanonicalIdentityDocumentAtDispatch(tx: CommandTransaction, document: SubjectDocument, configuration: SearchReceivingConfiguration, statementInput: CanonicalStatementInput | undefined): Promise<boolean>;
type Terms = Pick<IndexedSubject, 'labels' | 'aliases' | 'descriptions'>;
export type PreparedIdentityIndexDocument = Readonly<{
    document: SubjectDocument;
    statementInput?: CanonicalStatementInput;
    roles: Awaited<ReturnType<typeof identityErasureRoles>>;
    compare(tx: CommandTransaction, close: IdentityNativeReceipt): Promise<void>;
}>;
export declare function prepareCanonicalIdentityDocument(configuration: SearchReceivingConfiguration, job: IdentityJobRef, subject: string, loadTerms: (tx: CommandTransaction) => Promise<Readonly<{
    home: Partition;
    terms: Terms;
}> | null>, deadline: number, normalize: (actions: readonly IndexAction[]) => Promise<IndexAction[]>): Promise<PreparedIdentityIndexDocument | null>;
export {};
