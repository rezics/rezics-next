import type { Access } from '../request/access.ts';
/** A Realm's read grant gates every content item on its boards. Bind the
 * relationship before checkout, then recheck it with both read formulas at T.
 * Wrapping is identity-preserving: parent Content and worker authorization share
 * one wrap of the mounted Access.
 */
export declare function realmAwareContentAccess(access: Access): Access;
