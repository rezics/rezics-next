import type { CreateTransport } from './create-subject';
import {
  genericCreateDescriptor,
  genericCreateFact,
  genericCreateSpecializedPath,
  type GenericCreateDescriptor,
  type GenericCreateFact,
} from './generic-create-facts';

export type ChildIntent = { parent: string; type: string; property: string };
export type ChildDraft = { descriptor: GenericCreateDescriptor; fact: GenericCreateFact; parentHref: string };

const name = /^[A-Za-z][A-Za-z0-9+.-]*:[^\s]{1,240}$/u;

/** A public link identifies a suggested owner. The editor admits both ends before preparing a draft. */
export function childCreateHref({ locale, parent, type, property }: ChildIntent & { locale: string }) {
  return '/' + locale + '/catalogue/new?' + new URLSearchParams({ parent, type, property });
}

export function childIntent(search: Record<string, unknown>): ChildIntent | undefined {
  const { parent, type, property } = search;
  if (
    typeof parent !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(parent) ||
    typeof type !== 'string' ||
    !name.test(type) ||
    typeof property !== 'string' ||
    !name.test(property)
  )
    return;
  return { parent, type, property };
}

/** Seed the ordinary reviewable fact editor with a disclosed target and current vocabulary only. */
export async function prepareChildDraft(
  { parent, type, property }: ChildIntent,
  transport: Pick<CreateTransport, 'typeDirectory' | 'read'>,
): Promise<ChildDraft | undefined> {
  const directory = transport.typeDirectory;
  if (!directory) return;
  const [owner, selected] = await Promise.all([transport.read(parent), directory.descriptor(type)]);
  if (
    owner.state !== 'ready' ||
    owner.identity?.id !== parent ||
    !owner.identity.label.trim() ||
    !selected.ok ||
    selected.type.id !== type
  )
    return;
  const descriptor = genericCreateDescriptor(selected.type);
  if (!descriptor || genericCreateSpecializedPath(descriptor)) return;
  const field = descriptor.propertyDefinitions[property];
  if (
    !descriptor.definition.properties.includes(property) ||
    !field?.relation ||
    field.datatype !== 'wikibase-item' ||
    !field.targets?.length
  )
    return;
  const target = await directory.descriptor(owner.identity.type);
  if (!target.ok || target.type.id !== owner.identity.type || target.type.releaseDigest !== descriptor.releaseDigest)
    return;
  const types = [target.type.id, ...(target.type.definition?.bases ?? target.type.bases ?? [])];
  if (!field.targets.some((base) => types.includes(base))) return;
  const fact = genericCreateFact(descriptor, property);
  if (!fact) return;
  fact.statement.value = { type: 'value', content: parent };
  fact.targets = [{ id: parent, title: owner.identity.label, types, typeLabel: target.type.label, cover: null }];
  return { descriptor, fact, parentHref: owner.href };
}
