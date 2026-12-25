export { INTERNAL_ACTIONS, accessActionCatalogue, assertInternalActionDeclarations } from './action-declarations.ts';
export type { AccessCheck, PreparedAccessCheckInvocation, PreparedAccessCheckWork } from '../request/access.ts';
import type { Access, AccessConfig as KernelAccessConfig, AccountActor, AccessContext } from '../request/access.ts';
import { type AuthenticationConfig } from './authenticate.ts';
export type AccessConfig = KernelAccessConfig & {
    auth?: AuthenticationConfig;
};
/** Only the Access instance that authenticated this bearer can bind its current account point. */
export declare function privateSubjectBearer(access: Access, actor: AccountActor, pool: AccessContext['pool']): Readonly<{
    deadline: number;
    accountVersion: string;
    floor: string;
}> | null;
/**
 * App-local Access factory; the kernel supplies the mounted route catalogue.
 * Optional auth overrides the deployment's AUTH_ISSUER (HTTPS origin),
 * AUTH_AUDIENCE (HTTPS API URL), and AUTH_JWKS_URL (HTTPS public JWKS on the
 * issuer origin). All three are required only when authentication is used.
 * Only ES256 public keys are accepted; Auth credentials/private keys are never needed.
 */
export declare function createAccess(config: AccessConfig): Access;
/** Standalone instance denies authorization until an app supplies its own catalogue. */
export declare function access(): Access;
export type { ResourceRoleCatalogue } from './resource-roles.ts';
