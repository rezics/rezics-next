import type { Access, AccessConfig, AccessFactory, AccessRealmRoleReader } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { Pool } from 'pg';
export declare class KernelAccessCompositionError extends Error {
    constructor();
}
/** One Access per kernel, built on first use after composition from the complete
 * mounted catalogue; composition code receives Access lazily. Standalone test
 * compositions may supply their already-complete catalogue in resolveAccess.
 */
export declare function createKernelAccessResolver(options: {
    pool: Pool;
    tokens: KeyRing;
    clock: () => Date;
    /** Real wall time for the Realm membership role reader's request deadlines. */
    deadlineNow: () => number;
    access?: Access | AccessFactory;
    realmRoleReader?: AccessRealmRoleReader;
    /** Undefined until the kernel has mounted its last route. */
    composedActions?: () => AccessConfig['actions'] | undefined;
}): {
    resolveAccess: (config: AccessConfig) => Access;
    realmRoleReader: AccessRealmRoleReader;
};
