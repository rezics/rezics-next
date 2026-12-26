import type { IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import type { IdentityReceivingDisposition } from '../semantic/identity-receiving-effects-types.ts';
declare const drivers: readonly ['member', 'entry', 'label', 'session', 'copy', 'output'];
type Driver = (typeof drivers)[number];
type DriverProgress = Readonly<{
    driver: Driver;
    applicable: boolean;
    effects: string;
    digest: string;
    firstApplyEffects: string;
    firstApplyDigest: string;
}>;
export type ForeignLibraryDriverManifest = Readonly<{
    seal: string;
    drivers: readonly DriverProgress[];
}>;
/** Only the private logical Everything Source uses this role manifest.
 * Zero effects are provisional until the separately verified native EOF commits.
 */
export declare function foreignLibraryDriverManifest(seal: string): ForeignLibraryDriverManifest;
/** A sealed cursor can never be resumed with a new or shortened driver manifest. */
export declare function readForeignLibraryDriverManifest(value: unknown, seal: string): ForeignLibraryDriverManifest | null;
/** Add one effect only after its sealed Source application and job-home custody both committed. */
export declare function recordForeignLibraryDriverEffect(manifest: ForeignLibraryDriverManifest, input: Readonly<{
    role: Driver;
    disposition: IdentityReceivingDisposition;
    effectKey: string;
    accepted: IdentityNativeReceipt;
    applied: IdentityNativeReceipt;
    control: IdentityNativeReceipt;
}>): ForeignLibraryDriverManifest | null;
export {};
