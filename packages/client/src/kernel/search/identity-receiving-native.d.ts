import type { IdentitySourceSupportReaderFactory } from '../semantic/index.ts';
import type { OpenSearch } from './opensearch.ts';
import type { SearchIdentityReceivingNative } from './identity-receiving-native-contract.ts';
/** Derive the installed Source dependencies rather than maintaining a second configuration contract. */
export type SearchReceivingConfiguration = Parameters<IdentitySourceSupportReaderFactory>[0] & Readonly<{
    search: OpenSearch;
    consumer: string;
    index: string;
    identitySourceSupportReaderFactory: IdentitySourceSupportReaderFactory;
}>;
/** Common composition owns the lifetime. Only a genuine factory instance has an invocation store.
 * Neither the caller nor a persisted continuation can provide the private release observation.
 */
export declare function withSearchIdentityReceivingNativeInvocation<T>(native: SearchIdentityReceivingNative, body: () => Promise<T>): Promise<T>;
/** Six-method adapter over genuine native storage and installed Source readers. It never takes an
 * operation ID, closure boolean, caller receipt or alternate Pool as release/application authority.
 */
export declare function createSearchIdentityReceivingNative(configuration: SearchReceivingConfiguration): SearchIdentityReceivingNative;
