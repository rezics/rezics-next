import type { LibraryActor, NativeFollowProjection, NativeFollowTargetAdapter } from '../contract/index.ts';

/** The Page owner checks current visibility, deletion and the publisher account together. */
export type ReadFollowablePage = (
  actor: LibraryActor,
  id: string,
  deadline: number,
) => Promise<Readonly<{
  id: string;
  versionId: string;
  visibility: 'public' | 'unlisted' | 'private';
  name: string;
}> | null>;

export function createPageFollowTargetAdapter(read: ReadFollowablePage): NativeFollowTargetAdapter {
  return Object.freeze({
    targetType: 'page' as const,
    async observe(actor: LibraryActor, id: string, deadline: number, presentation?: 'public-records') {
      const before = await read(actor, id, deadline);
      const admitted =
        before?.id === id &&
        (before.visibility === 'public' || (before.visibility === 'unlisted' && presentation !== 'public-records'));
      const value: NativeFollowProjection | null = admitted
        ? {
            target: { id, type: 'page', label: before.name },
            destination: { kind: 'page', pageId: id },
          }
        : null;
      return {
        value,
        async current() {
          const after = await read(actor, id, deadline);
          return (
            after?.id === before?.id &&
            after?.versionId === before?.versionId &&
            after?.visibility === before?.visibility &&
            after?.name === before?.name
          );
        },
      };
    },
  });
}
