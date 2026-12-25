import type { ActionCatalogue } from '../request/access.ts';
/** Fixed native checks without mounted routes; call sites are listed in the Access README. */
export declare const DEVICE_AUTHORIZATION_GATE = "device_authorization";
export declare const DEVICE_AUTHORIZATION_GATE_ACTION: "gate:device_authorization";
export declare const INTERNAL_ACTIONS: ActionCatalogue;
/** Also called at kernel startup, before its lazy Access is first used. */
export declare function assertInternalActionDeclarations(actions: ActionCatalogue): void;
export declare function accessActionCatalogue(declared: ActionCatalogue): Map<string, {
    anonymous: boolean;
    replay?: 'self-account-read';
    authority?: 'own-account';
    'x-resource-types'?: readonly string[];
}>;
/** Trusted release artifact only. Keep the declaration boundary independent of HTTP and SQL.
 * Resource resolution and user-specific decisions still belong to native Access. */
export declare function declaredAccountActions(): ActionCatalogue;
