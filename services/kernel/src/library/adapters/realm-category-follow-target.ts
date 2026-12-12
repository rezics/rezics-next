import type {
  FollowDestination,
  LibraryActor,
  NativeFollowProjection,
  NativeFollowTargetAdapter,
} from '../contract/index.ts';

type FollowableRealmCategory = Readonly<{
  id: string;
  realmId: string;
  category: Extract<FollowDestination, { kind: 'realm_category' }>['category'];
  revision: string;
  label: string;
}>;
type ReadFollowableRealmCategory = (
  actor: LibraryActor,
  id: string,
  deadline: number,
) => Promise<FollowableRealmCategory | null>;

/** The Realm owner supplies an authorized current category and its exact destination. */
export function createRealmCategoryFollowTargetAdapter(read: ReadFollowableRealmCategory): NativeFollowTargetAdapter {
  return Object.freeze({
    targetType: 'realm_category' as const,
    async observe(actor: LibraryActor, id: string, deadline: number) {
      const before = await read(actor, id, deadline);
      const value: NativeFollowProjection | null =
        before?.id === id && before.realmId !== id
          ? {
              target: { id, type: 'realm_category', label: before.label },
              destination: { kind: 'realm_category', realmId: before.realmId, category: before.category },
            }
          : null;
      return {
        value,
        async current() {
          const after = await read(actor, id, deadline);
          return (
            after?.id === before?.id &&
            after?.realmId === before?.realmId &&
            after?.category === before?.category &&
            after?.revision === before?.revision &&
            after?.label === before?.label
          );
        },
      };
    },
  });
}
