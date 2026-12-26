import type { CollectionMemberAdmission } from '../owner-filter.ts';
import type { KeyRing } from '../../tokens/seal.ts';
import type { Pool } from 'pg';
import type { NativeLibraryPresentationPorts } from './presentation.ts';
import type { Access, Actor } from '../../request/access.ts';
import { type DynamicBuiltinCollectionKey } from '../builtin-identity.ts';
import type { CollectionKind } from '../collection-kind.ts';
import { ownerQueryWork, type OwnerQueryDependencies } from '../builtin-runtime-query.ts';
import type { FilterDocument } from '@rezics/filter';
export type BuiltinCollectionView = {
    id: string;
    curatorAccountId: string;
    membershipKind: 'dynamic';
    builtinKind: 'everything' | 'state' | 'liked';
    builtin: DynamicBuiltinCollectionKey;
    builtinLabels?: Readonly<Record<string, string>>;
    visibility: 'private' | 'public' | 'unlisted';
    title: string | null;
    description: string | null;
    revision: number;
    presentationKind: CollectionKind['presentationKind'];
    presentationKindSource: CollectionKind['presentationKindSource'];
    cover: null;
    coverSource: 'none' | 'pending';
};
export type DynamicMemberView = {
    kind: 'dynamic';
    subjectId: string;
};
type ReadScope = 'collection:read' | 'collection:update' | 'collection:delete';
/** Logical owner reads share the native account/scopes boundary. They create no header, grant, receipt or work. */
export declare function createNativeBuiltinRuntime(ports: NativeLibraryPresentationPorts, config: Omit<OwnerQueryDependencies, 'access'> & {
    access?: Access;
    tokens?: KeyRing;
}): {
    read: (actor: Actor, id: string, scope?: ReadScope, deadline?: number, forMembers?: boolean) => Promise<BuiltinCollectionView | null>;
    discover: (actor: Actor, after?: string | null, limit?: number) => Promise<BuiltinCollectionView[]>;
    resolve: (actor: Actor, key: Exclude<DynamicBuiltinCollectionKey, {
        kind: 'liked';
    }>, deadline?: number) => Promise<BuiltinCollectionView | null>;
    members: (actor: import("./authorization.ts").LibraryActor, id: string, options?: import("../contract/builtin-presentation.ts").BuiltinMemberOptions<{
        filter: FilterDocument;
        releaseDigest: string;
        admission?: CollectionMemberAdmission;
        pageWork?: ReturnType<typeof ownerQueryWork>;
    }>) => Promise<{
        members: DynamicMemberView[];
        next: string | null;
    } | {
        preparing: true;
    }>;
    sourceVersion: (actor: Actor, source: BuiltinCollectionView, deadline: number, allowAbsent?: boolean) => Promise<string>;
};
/** Internal native primitive for the real participant/retained plan integration. Never a successful member page. */
export declare function readNativeBuiltinOriginalInputs(ports: NativeLibraryPresentationPorts, pool: Pool, accountId: string, after: string | null, limit: number): Promise<{
    fact: {
        clear?: {
            sequence: bigint;
        };
        original: string;
        presence: boolean | null;
        families: {
            entry: boolean;
            label: boolean | null;
            session: boolean;
            copy: boolean;
        };
        state: {
            id: string;
            sequence: bigint | null;
            pin: import("@rezics/definitions").LibraryProfilePin | null;
        } | null;
    };
    mapping: import("../../semantic/contract/identity-values.ts").IdentityMapping;
}[]>;
export {};
