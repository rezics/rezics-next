import type { FollowDestination, LibraryActor, NativeFollowTargetAdapter } from '../contract/index.ts';
type FollowableRealmCategory = Readonly<{
    id: string;
    realmId: string;
    category: Extract<FollowDestination, {
        kind: 'realm_category';
    }>['category'];
    revision: string;
    label: string;
}>;
type ReadFollowableRealmCategory = (actor: LibraryActor, id: string, deadline: number) => Promise<FollowableRealmCategory | null>;
/** The Realm owner supplies an authorized current category and its exact destination. */
export declare function createRealmCategoryFollowTargetAdapter(read: ReadFollowableRealmCategory): NativeFollowTargetAdapter;
export {};
