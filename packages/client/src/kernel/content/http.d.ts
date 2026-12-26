import { benchmarkRoutes } from './benchmarks/routes.ts';
import type { Dependencies as ContentDependencies } from './routes.ts';
import { contentRoutes, likeRoutes, subjectReactionRoutes } from './routes.ts';
import type { Dependencies as NoticeDependencies } from './notice-routes.ts';
import { noticeRoutes } from './notice-routes.ts';
import type { Dependencies as MediaDependencies } from './media-routes.ts';
import { mediaRoutes } from './media-routes.ts';
import { hostedChapterRoutes } from './hosted-chapters-routes.ts';
import { knowledgeRoutes } from './knowledge-routes.ts';
import { conversationRoutes } from './conversation-routes.ts';
import { knowledgeCollaborationRoutes } from './knowledge-collaboration-routes.ts';
import { revisionDisclosureRoutes } from './revision-disclosure-routes.ts';
import { communityPollDirectoryRoutes } from './community-poll-directory-routes.ts';
import type { FavoriteDependencies } from './favorite-authority.ts';
import { favoriteRoutes } from './favorite-routes.ts';
/** Explicit operands for Content's HTTP surface. The trusted kernel composition constructs each object; no
 * route reads the environment, the network, a UUID source or a clock by itself. */
export type ContentHttpDependencies = Readonly<{
    content: ContentDependencies & FavoriteDependencies;
    notice: NoticeDependencies;
    media: MediaDependencies;
}>;
/** Register on one request host, in dependency order. */
export declare function mountContentHttp(app: Parameters<typeof contentRoutes>[0], dependencies: ContentHttpDependencies): void;
/** The route surface Content contributes to the kernel's composed type. */
export type ContentHttpRoutes = ReturnType<typeof contentRoutes> & ReturnType<typeof communityPollDirectoryRoutes> & ReturnType<typeof hostedChapterRoutes> & ReturnType<typeof favoriteRoutes> & ReturnType<typeof revisionDisclosureRoutes> & ReturnType<typeof knowledgeRoutes> & ReturnType<typeof knowledgeCollaborationRoutes> & ReturnType<typeof benchmarkRoutes> & ReturnType<typeof conversationRoutes> & ReturnType<typeof noticeRoutes> & ReturnType<typeof subjectReactionRoutes> & ReturnType<typeof likeRoutes> & ReturnType<typeof mediaRoutes>;
export { prepareContentHttpValidators } from './routes.ts';
/** HTTP composition reads the same declaration as the worker: events, operations, permissions, work,
 * effects, plus the mount function this module owns. */
export declare function contentHttpDeclaration(): Readonly<{
    name: 'content';
    events: typeof import("./declared-catalogue.ts").contentDeclaredEvents;
    operations: readonly Readonly<{
        operationId: string;
        method: import("@rezics/operations").OperationMethod;
        path: string;
        action: string;
        audience: import("@rezics/operations").OperationAudience;
        security: readonly import("@rezics/operations").OperationSecurity[];
        exposure: string;
        resourceTypes: readonly string[];
        replayAuthorization?: 'self-account-read';
        authority?: import("@rezics/operations").OperationAuthority;
        rateLimit?: import("@rezics/operations").OperationRateLimit;
        readOnly?: true;
        privateResponse?: true;
        bodyMode?: 'raw';
        requiresMount?: string;
        requiredActions?: readonly string[];
        requiredExposures?: readonly string[];
        contracts: import("@rezics/operations").OperationContractReferences;
    }>[];
    permissions: import("../access/viewer-actions.ts").ViewerActionResources;
    work: typeof import("./register.ts").createContentWorkModule;
    effects: typeof import("./register.ts").contentDeclaredEffects;
    actions: import("../request/access.ts").ActionCatalogue;
    mount: typeof mountContentHttp;
}>;
