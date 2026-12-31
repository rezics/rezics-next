import type { KernelClient, SubjectRead, SubjectReadQuery } from '@rezics/client';
import { candidateContext } from '../pages/visit-host-port';
import type { GameCurrentVisit } from './game-current-visit';
import { encodedBytes } from './release-fidelity/encoding';
import { pickText } from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import { effectiveRelationTargets } from '@rezics/definitions/contract';
import { checkSubjectInput, type Violation } from '@rezics/definitions/validate';
import type { SessionEnv } from '../../session/client';
import type { CreateResult, InitialSubject } from './create-subject';
import { createSubjectRecord } from './create-subject-request';
import { editableScalar, type StatementInput } from './statement-editor';
import { gameTypes } from './contract/media-types';

export const gameUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export type GameItem = InitialSubject & { statements: Record<string, StatementInput[]> };
export type GameCommand = { item: GameItem; key: string };
export type GameRead =
  | { ok: false; reason: 'denied' | 'invalid' | 'stale' | 'unavailable' }
  | { ok: true; digest: string; release: Release; public: SubjectRead | null };
export type GameGroup = 'credits' | 'classification' | 'relations' | 'facts';
const terms = new Set(['schema:name', 'schema:alternateName', 'schema:description']);

/** The creator, specialist correction links and reader admit the same exact identities. */
export function gameType(release: Pick<Release, 'types' | 'properties'>, type: string): boolean {
  return !!release.types[type] && gameTypes.some((id) => id === type);
}
export function gameFields(release: Pick<Release, 'types' | 'properties'>, type: string): string[] {
  if (!gameType(release, type)) return [];
  return release.types[type]!.properties.filter((id) => {
    const property = release.properties[id];
    return (
      !terms.has(id) &&
      !!property &&
      ((property.datatype === 'wikibase-item' && !!property.relation) || editableScalar(property))
    );
  });
}
export function gameGroups(release: Pick<Release, 'types' | 'properties'>, type: string): Record<GameGroup, string[]> {
  const groups: Record<GameGroup, string[]> = { credits: [], classification: [], relations: [], facts: [] };
  for (const id of gameFields(release, type)) {
    const relation = release.properties[id]!.relation;
    groups[
      relation?.group === 'credit'
        ? 'credits'
        : relation?.group === 'classification'
          ? 'classification'
          : relation
            ? 'relations'
            : 'facts'
    ].push(id);
  }
  return groups;
}
export function gameTarget(
  release: Pick<Release, 'properties' | 'types'>,
  property: string,
  type: string,
  holder = '',
) {
  const targets = effectiveRelationTargets(holder, property, release.properties[property]?.targets ?? []);
  return targets.some((base) => base === type || release.types[type]?.bases.includes(base));
}

export async function readGameProfile(client: KernelClient, id?: string, visit?: GameCurrentVisit): Promise<GameRead> {
  if (id !== undefined && !gameUuid.test(id)) return { ok: false, reason: 'denied' };
  try {
    const [subject, active] = await Promise.all([
      id
        ? client.subjects({ id }).get({
            query: { context: visit?.context ?? candidateContext } as SubjectReadQuery,
          })
        : undefined,
      client.definitions.active.get(),
    ]);
    if (subject && [403, 404, 308].includes(subject.status)) return { ok: false, reason: 'denied' };
    if ((id && (subject?.status !== 200 || !subject.data)) || active.status !== 200 || !active.data)
      return { ok: false, reason: 'unavailable' };
    if (
      subject?.data &&
      (subject.data.subject.id !== id ||
        subject.data.subject.context !== (visit?.context ?? candidateContext) ||
        (visit?.type !== undefined && subject.data.subject.type !== visit.type) ||
        (visit?.release !== undefined && active.data.digest !== visit.release))
    )
      return { ok: false, reason: 'stale' };
    if (subject?.data && encodedBytes(subject.data) > 2 * 1024 * 1024) return { ok: false, reason: 'unavailable' };
    const bundle = await client.definitions.releases({ digest: active.data.digest }).get();
    if (bundle.status !== 200 || !bundle.data || bundle.data.digest !== active.data.digest)
      return { ok: false, reason: 'unavailable' };
    if (encodedBytes(bundle.data) > 4 * 1024 * 1024 || Object.keys(bundle.data.release.types).length > 1024)
      return { ok: false, reason: 'unavailable' };
    const release = bundle.data.release as Release;
    if (!release.types || !release.properties) return { ok: false, reason: 'unavailable' };
    if (subject?.data && !gameType(release, subject.data.subject.type)) return { ok: false, reason: 'invalid' };
    return { ok: true, digest: bundle.data.digest, release, public: subject?.data ?? null };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** Native validation owns values, cardinalities, qualifiers, references, units and emitted constraints. */
export function gameDraft(release: Release, initial: InitialSubject, statements: StatementInput[]) {
  const item: GameItem = { ...initial, statements: {} };
  for (const statement of statements) (item.statements[statement.property.id] ??= []).push(structuredClone(statement));
  const errors: Violation[] = checkSubjectInput(item, release).violations;
  if (!gameType(release, item.type)) errors.push({ pointer: '/type', code: 'unsupported' });
  const fields = gameFields(release, item.type);
  for (const id of Object.keys(item.statements))
    if (!fields.includes(id)) errors.push({ pointer: `/statements/${id}`, code: 'unsupported' });
  return { item, errors };
}
export async function createGameProfile(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  command: GameCommand,
  locale: string,
  preparedAuthorization?: string,
): Promise<CreateResult> {
  const read = await readGameProfile(client);
  if (!read.ok) return { ok: false, reason: 'unavailable' };
  const draft = gameDraft(read.release, command.item, Object.values(command.item.statements).flat());
  // Keep the exact supplied map, including rejecting disguised property keys.
  if (
    Object.entries(command.item.statements).some(([id, entries]) => entries.some((entry) => entry.property.id !== id))
  )
    draft.errors.push({ pointer: '/statements', code: 'invalid_format' });
  if (draft.errors.length) return { ok: false, reason: 'invalid', errors: draft.errors, refreshDefinitions: true };
  return createSubjectRecord(client, request, sessionEnv, command, locale, preparedAuthorization);
}
export function gameDefinitions(release: Release, locale: string) {
  return gameTypes.flatMap((id) => {
    const type = release.types[id];
    if (!type) return [];
    const label = pickText(type.labels, locale);
    const description = pickText(type.descriptions ?? {}, locale);
    if (!label.text) return [];
    const bases = type.bases.filter((base) => typeof base === 'string' && base.length > 0);
    return [
      {
        id,
        label: label.text,
        description: description.text,
        ...(label.lang ? { labelLanguage: label.lang } : {}),
        ...(description.lang ? { descriptionLanguage: description.lang } : {}),
        ...(bases.length ? { bases } : {}),
      },
    ];
  });
}
