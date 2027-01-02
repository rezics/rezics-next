import { interactiveRoutes } from './interactive/routes.ts';
import { driveRoutes } from './files/routes.ts';
import { BlocksSnapshotSchema, CoreSnapshotSchema, TextSnapshotSchema } from '@rezics/document';
import { musicRoutes } from './music/routes.ts';
import { videoRoutes } from './video/routes.ts';
import type { VideoDependencies } from './video/operations.ts';
import { pageRoutes } from './pages/routes.ts';
import { benchmarkRoutes } from './benchmarks/routes.ts';
import type { Dependencies as ContentDependencies } from './routes.ts';
import { contentRoutes, likeRoutes, subjectReactionRoutes } from './routes.ts';
import type { Dependencies as NoticeDependencies } from './notice-routes.ts';
import { noticeRoutes } from './notice-routes.ts';
import type { Dependencies as MediaDependencies } from './media-routes.ts';
import { mediaRoutes } from './media-routes.ts';
import { contentDeclaration } from './register.ts';
import { hostedChapterRoutes } from './hosted-chapters-routes.ts';
import { memoRoutes } from './memos/routes.ts';
import { tableRoutes } from './tables/routes.ts';
import { knowledgeRoutes } from './knowledge-routes.ts';
import { conversationRoutes } from './conversation-routes.ts';
import { knowledgeCollaborationRoutes } from './knowledge-collaboration-routes.ts';
import { revisionDisclosureRoutes } from './revision-disclosure-routes.ts';
import { communityPollDirectoryRoutes } from './community-poll-directory-routes.ts';
import { NATIVE_CONTENT_ACTIONS } from './actions.ts';
import type { FavoriteDependencies } from './favorite-authority.ts';
import { favoriteRoutes } from './favorite-routes.ts';

export type {
  ModerationDirectoryAuthorityReader,
  ModerationDirectoryCandidateReader,
} from './moderation-directory-authority.ts';

/** Explicit operands for Content's HTTP surface. The trusted kernel composition constructs each object; no
 * route reads the environment, the network, a UUID source or a clock by itself. */
export type ContentHttpDependencies = Readonly<{
  content: ContentDependencies & FavoriteDependencies;
  notice: NoticeDependencies;
  media: MediaDependencies;
  interactiveStore?: import('./interactive/objects.ts').InteractiveStore | undefined;
  video: VideoDependencies;
}>;

/** Register on one request host, in dependency order. */
export function mountContentHttp(app: Parameters<typeof contentRoutes>[0], dependencies: ContentHttpDependencies) {
  // Elysia emits a component reference for each cyclic root. Register the definitions that the
  // document formats already own so every published reference resolves, including nested nodes.
  app.model({ ...TextSnapshotSchema.$defs, ...BlocksSnapshotSchema.$defs, ...CoreSnapshotSchema.$defs });
  communityPollDirectoryRoutes(app, dependencies.content);
  contentRoutes(app, dependencies.content);
  hostedChapterRoutes(app, dependencies.content);
  knowledgeRoutes(app, dependencies.content);
  memoRoutes(app, dependencies.content);
  tableRoutes(app, dependencies.content);
  revisionDisclosureRoutes(app, dependencies.content);
  knowledgeCollaborationRoutes(app, dependencies.content);
  pageRoutes(app, dependencies.content);
  benchmarkRoutes(app, dependencies.content);
  conversationRoutes(app, dependencies.content);
  favoriteRoutes(app, dependencies.content);
  noticeRoutes(app, dependencies.notice);
  subjectReactionRoutes(app, dependencies.content);
  likeRoutes(app, dependencies.content);
  mediaRoutes(app, dependencies.media);
  videoRoutes(app, dependencies.video);
  musicRoutes(app, dependencies.video);
  driveRoutes(app, dependencies.video);
  interactiveRoutes(app, dependencies.video, dependencies.interactiveStore, dependencies.content.realmParticipation);
}

/** Each branch extends the same request host. Chaining and intersecting those
 * return types would repeat every parent route in the installed client. */
export type ContentHttpRoutes = ReturnType<typeof contentRoutes> &
  ReturnType<typeof communityPollDirectoryRoutes> &
  ReturnType<typeof hostedChapterRoutes> &
  ReturnType<typeof favoriteRoutes> &
  ReturnType<typeof revisionDisclosureRoutes> &
  ReturnType<typeof knowledgeRoutes> &
  ReturnType<typeof memoRoutes> &
  ReturnType<typeof tableRoutes> &
  ReturnType<typeof knowledgeCollaborationRoutes> &
  ReturnType<typeof pageRoutes> &
  ReturnType<typeof benchmarkRoutes> &
  ReturnType<typeof conversationRoutes> &
  ReturnType<typeof noticeRoutes> &
  ReturnType<typeof subjectReactionRoutes> &
  ReturnType<typeof likeRoutes> &
  ReturnType<typeof mediaRoutes> &
  ReturnType<typeof interactiveRoutes> &
  ReturnType<typeof driveRoutes> &
  ReturnType<typeof musicRoutes> &
  ReturnType<typeof videoRoutes>;

export { readFollowablePage } from './pages/follow-target.ts';
export { prepareContentHttpValidators } from './routes.ts';

/** HTTP composition reads the same declaration as the worker: events, operations, permissions, work,
 * effects, plus the mount function this module owns. */
export function contentHttpDeclaration() {
  return Object.freeze({
    ...contentDeclaration(),
    actions: NATIVE_CONTENT_ACTIONS,
    mount: mountContentHttp,
  });
}
