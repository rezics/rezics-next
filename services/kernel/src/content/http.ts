import { benchmarkRoutes } from './benchmarks/routes.ts';
import type { Dependencies as ContentDependencies } from './routes.ts';
import { contentRoutes, likeRoutes, subjectReactionRoutes } from './routes.ts';
import type { Dependencies as NoticeDependencies } from './notice-routes.ts';
import { noticeRoutes } from './notice-routes.ts';
import type { Dependencies as MediaDependencies } from './media-routes.ts';
import { mediaRoutes } from './media-routes.ts';
import { contentDeclaration } from './register.ts';
import { hostedChapterRoutes } from './hosted-chapters-routes.ts';
import { knowledgeRoutes } from './knowledge-routes.ts';
import { conversationRoutes } from './conversation-routes.ts';
import { knowledgeCollaborationRoutes } from './knowledge-collaboration-routes.ts';
import { revisionDisclosureRoutes } from './revision-disclosure-routes.ts';
import { communityPollDirectoryRoutes } from './community-poll-directory-routes.ts';
import { NATIVE_CONTENT_ACTIONS } from './actions.ts';
import type { FavoriteDependencies } from './favorite-authority.ts';
import { favoriteRoutes } from './favorite-routes.ts';

/** Explicit operands for Content's HTTP surface. The trusted kernel composition constructs each object; no
 * route reads the environment, the network, a UUID source or a clock by itself. */
export type ContentHttpDependencies = Readonly<{
  content: ContentDependencies & FavoriteDependencies;
  notice: NoticeDependencies;
  media: MediaDependencies;
}>;

/** Content's HTTP declaration. Mount order is part of the contract: content routes, then notices, then subject
 * reactions on the base application, then media on the content application. Returns the applications the kernel
 * composes further (its access routes continue from `media`). */
export function mountContentHttp(
  searched: Parameters<typeof contentRoutes>[0],
  app: Parameters<typeof subjectReactionRoutes>[0],
  dependencies: ContentHttpDependencies,
) {
  communityPollDirectoryRoutes(searched, dependencies.content);
  const chapters = hostedChapterRoutes(contentRoutes(searched, dependencies.content), dependencies.content);
  const knowledge = knowledgeRoutes(chapters, dependencies.content);
  const content = revisionDisclosureRoutes(knowledge, dependencies.content);
  knowledgeCollaborationRoutes(knowledge, dependencies.content);
  benchmarkRoutes(searched, dependencies.content);
  conversationRoutes(searched, dependencies.content);
  favoriteRoutes(content as unknown as Parameters<typeof favoriteRoutes>[0], dependencies.content);
  noticeRoutes(content as unknown as Parameters<typeof noticeRoutes>[0], dependencies.notice);
  subjectReactionRoutes(app, dependencies.content);
  likeRoutes(app, dependencies.content);
  const media = mediaRoutes(content as unknown as Parameters<typeof mediaRoutes>[0], dependencies.media);
  return { content, media };
}

/** The route surface Content contributes to the kernel's composed type. */
export type ContentHttpRoutes = ReturnType<typeof contentRoutes> &
  ReturnType<typeof communityPollDirectoryRoutes> &
  ReturnType<typeof hostedChapterRoutes> &
  ReturnType<typeof favoriteRoutes> &
  ReturnType<typeof revisionDisclosureRoutes> &
  ReturnType<typeof knowledgeRoutes> &
  ReturnType<typeof knowledgeCollaborationRoutes> &
  ReturnType<typeof benchmarkRoutes> &
  ReturnType<typeof conversationRoutes> &
  ReturnType<typeof noticeRoutes> &
  ReturnType<typeof subjectReactionRoutes> &
  ReturnType<typeof likeRoutes> &
  ReturnType<typeof mediaRoutes>;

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
