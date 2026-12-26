import type { PublishingAs } from '@rezics/access';
import { type CommandAttempt } from '../command/command.ts';
import type { AccessContext, Actor, AccountActor, Resource } from '../request/access.ts';
import type { ResourceCreationEntry } from './creation-manifest.ts';
export type Publication = Readonly<PublishingAs & {
    placeId: string;
}>;
/** Only Content's exact discussion manifest may change the creator. Scope
 * evidence is held only during Access preparation, never on the bearer. */
export declare function withPublishingPrincipal<T>(input: {
    attempt: CommandAttempt;
    context: AccessContext;
    actor: Actor;
    action: string;
    parent: Resource;
    declared: readonly ResourceCreationEntry[] | undefined;
    publication: Publication;
}, prepare: (deadline: number) => Promise<T>): Promise<T>;
/** Reuse the ordinary two-party grant, role and denial formula. The source
 * assignment has already been checked at T with its own bounded lifetime. */
export declare function publishingPrincipal(attempt: CommandAttempt, actor: AccountActor, action: string, resource: Resource): Readonly<{
    actor: AccountActor;
    action: string;
    parentId: string;
    publication: Publication;
    automated: boolean;
    deadline: number;
}> | undefined;
