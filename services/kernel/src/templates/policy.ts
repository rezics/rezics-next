import type { Pool } from 'pg';
import type { TemplateCard, TemplateDraft, TemplateKind, TemplateVisibility } from '@rezics/document/template-library';
import {
  instantiateTemplate,
  isTemplateDefinition,
  templateKind,
  type TemplateDefinition,
} from '@rezics/document/templates';
import { readNativeAccountStates } from '../access/account-authority.ts';
import { accessCheck } from '../access/check.ts';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import { prepareRealmHeadRead } from '../community/realm-read.ts';
import { partitionReadClients } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import {
  AuthenticationError,
  type Actor,
  type Access,
  type AccessClient,
  type AccessRealmRoleReader,
} from '../request/access.ts';
import { derivedId, partitionOf, routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { templateMode, templatesEnabled } from './availability.ts';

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
export type RealmPermission = { manage: boolean; read: boolean };
export const denied = (): ProblemError => new ProblemError('not_found');
export const forbidden = (): ProblemError => new ProblemError('forbidden');
export const conflict = (): ProblemError => new ProblemError('conflict');
export const invalid = (): ProblemError => new ProblemError('invalid_request');
export function requireActor(actor: Actor) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  return actor;
}
export function requireMode(write = false) {
  const mode = templateMode();
  if (mode === 'off') throw new ProblemError('template_unavailable');
  if (write && mode !== 'active') throw new ProblemError('template_read_only');
}
export function requireRoute(id: string) {
  const route = routeOf(id);
  if (route === null) throw invalid();
  return route;
}
export function viewerId(actor: Actor): string | null {
  return actor.kind === 'account' && actor.scopes.includes('template:read') ? actor.accountId : null;
}

export function checkText(input: string) {
  if (input.includes('\0') || !input.isWellFormed()) throw invalid();
}
export function validateDefinition(definition: unknown): asserts definition is TemplateDefinition {
  if (!isTemplateDefinition(definition)) throw invalid();
  if (!templatesEnabled(templateKind(definition))) throw new ProblemError('template_read_only');
}
export function validatedDraft(draft: TemplateDraft): TemplateDraft {
  validateDefinition(draft.definition);
  const title = draft.title.trim(),
    tags = draft.tags.map((tag) => tag.trim());
  for (const value of [title, draft.description, ...tags]) checkText(value);
  if (!title || tags.some((value) => !value) || new Set(tags.map((value) => value.toLowerCase())).size !== tags.length)
    throw invalid();
  return { ...draft, title, tags };
}
export function instantiate(
  definition: TemplateDefinition,
  inputs: Record<string, unknown>,
  instance?: { id: string; transactionId: string },
) {
  let index = 0;
  const fresh = instance
    ? () => derivedId(instance.id, 'template.v1/' + instance.transactionId + '/' + index++, requireRoute(instance.id))
    : undefined;
  try {
    return instantiateTemplate(definition, inputs, fresh);
  } catch {
    throw invalid();
  }
}

/** Prepare before checkout, decide against the snapshot that will disclose content or apply a command. */
export async function prepareRealm(config: Config, actor: Actor, realmId: string | null, deadline: number) {
  if (!realmId || actor.kind !== 'account') return async () => ({ read: false, manage: false });
  const target = { route: requireRoute(realmId), id: realmId };
  const access = config.access();
  const canRead = await prepareRealmHeadRead({ pool: config.pool, access }, actor, target, deadline);
  const canManage = actor.scopes.includes('realm:manage')
    ? await accessCheck(access, actor, 'realm:manage', target, { pool: config.pool, deadline })
    : undefined;
  return async (db: AccessClient, time: AuthoritativeTime): Promise<RealmPermission> => {
    if (!(await canRead(db, time))) return { read: false, manage: false };
    const manage = Boolean(canManage && (await canManage(db, time)));
    const roles = manage
      ? null
      : await config.roles(db, { realmId, accountId: actor.accountId, at: authoritativeTimeValue(time) });
    return { manage, read: manage || !!roles?.some((role) => role.member) };
  };
}
export async function activeOwners(db: AccessClient, heads: Pick<Head, 'owner_id' | 'route'>[]) {
  const ids = [...new Set(heads.map((head) => head.owner_id))];
  const homes = [
    ...new Set([...ids.map((id) => partitionOf(requireRoute(id))), ...heads.map((head) => partitionOf(head.route))]),
  ];
  if (homes.length) await partitionReadClients(db, homes);
  if (!ids.length) return new Set<string>();
  const rows = await readNativeAccountStates(db, ids);
  return new Set(rows.filter((row) => row.state === 'active' && row.fenced === false).map((row) => row.id));
}

export function accessFor(head: Head, viewer: string | null, permission: RealmPermission) {
  const editable = head.realm_id ? permission.manage : head.owner_id === viewer;
  const published =
    !head.retired &&
    head.published !== null &&
    (head.realm_id ? head.visibility === 'realm' && permission.read : head.visibility === 'public');
  return { editable, visible: editable || published };
}

export function present(head: Head, item: Item, editable: boolean, cite: boolean): TemplateCard {
  return {
    id: head.id,
    ownerId: head.owner_id,
    realmId: head.realm_id,
    visibility: head.visibility,
    revision: item.revision,
    published: head.published,
    version: editable ? head.version : item.revision,
    retired: head.retired,
    editable,
    kind: item.kind,
    saved: item.saved,
    uses: Number(head.uses),
    saves: Number(head.saves),
    updatedAt: (editable ? head.updated_at : head.published_at!).toISOString(),
    title: item.title,
    description: item.description,
    tags: item.tags,
    language: item.language,
    subjectIds: item.subject_ids,
    source:
      cite && head.source_id && head.source_revision ? { id: head.source_id, revision: head.source_revision } : null,
  };
}
