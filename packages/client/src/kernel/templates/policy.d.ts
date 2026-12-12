import type { Pool } from 'pg';
import type { TemplateCard, TemplateDraft, TemplateKind, TemplateVisibility } from '@rezics/document/template-library';
import { type TemplateDefinition } from '@rezics/document/templates';
import { type AuthoritativeTime } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { type Actor, type Access, type AccessClient, type AccessRealmRoleReader } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
export type Config = {
    pool: Pool;
    access: () => Access;
    clock: () => Date;
    roles: AccessRealmRoleReader;
    tokens: KeyRing;
    requireSubjects: (actor: Actor, ids: string[], deadline: number) => Promise<void>;
};
export type Head = {
    route: number;
    id: string;
    owner_id: string;
    realm_id: string | null;
    visibility: TemplateVisibility;
    published: number | null;
    latest: number;
    version: number;
    retired: boolean;
    updated_at: Date;
    published_at: Date | null;
    source_id: string | null;
    source_revision: number | null;
    saves: string;
    uses: string;
};
export type Item = {
    revision: number;
    title: string;
    description: string;
    tags: string[];
    language: string;
    subject_ids: string[];
    kind: TemplateKind;
    format_version: number;
    saved: boolean;
};
export type RealmPermission = {
    manage: boolean;
    read: boolean;
};
export declare const denied: () => ProblemError;
export declare const forbidden: () => ProblemError;
export declare const conflict: () => ProblemError;
export declare const invalid: () => ProblemError;
export declare function requireActor(actor: Actor): import("../request/access.ts").AccountActor;
export declare function requireMode(write?: boolean): void;
export declare function requireRoute(id: string): number;
export declare function viewerId(actor: Actor): string | null;
export declare function checkText(input: string): void;
export declare function validateDefinition(definition: unknown): asserts definition is TemplateDefinition;
export declare function validatedDraft(draft: TemplateDraft): TemplateDraft;
export declare function instantiate(definition: TemplateDefinition, inputs: Record<string, unknown>, instance?: {
    id: string;
    transactionId: string;
}): import("@rezics/document").DocumentSnapshot;
/** Prepare before checkout, decide against the snapshot that will disclose content or apply a command. */
export declare function prepareRealm(config: Config, actor: Actor, realmId: string | null, deadline: number): Promise<(db: AccessClient, time: AuthoritativeTime) => Promise<RealmPermission>>;
export declare function activeOwners(db: AccessClient, heads: Pick<Head, 'owner_id' | 'route'>[]): Promise<Set<string>>;
export declare function accessFor(head: Head, viewer: string | null, permission: RealmPermission): {
    editable: boolean;
    visible: boolean;
};
export declare function present(head: Head, item: Item, editable: boolean, cite: boolean): TemplateCard;
