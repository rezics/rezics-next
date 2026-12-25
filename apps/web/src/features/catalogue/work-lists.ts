import type { Release } from '@rezics/definitions';
import { pickText } from '@rezics/composition';
type Vocabulary = Pick<Release, 'types' | 'properties'>;

// Reading priority only. The released holder properties and targets decide admission in each direction.
const sections = [
  'rezics:scene',
  'rezics:gamePart',
  'rezics:gameChoice',
  'rezics:arcPart',
  'rezics:editionOfGame',
  'rezics:bundleOfGame',
  'wdt:P8646',
  'rezics:includedWork',
  'rezics:programme',
  'rezics:performedWork',
  'rezics:performanceRecording',
  'rezics:recipeStep',
  'rezics:relatedRecipe',
  'rezics:modelInFamily',
  'rezics:releaseOfAIModel',
  'rezics:releaseOfSoftware',
  'rezics:releaseNotes',
  'rezics:documentation',
  'rezics:softwarePart',
  'rezics:versionOfAsset',
  'rezics:releaseOfPackage',
  'rezics:includesAsset',
  'rezics:includesPackage',
  'rezics:packagesWork',
  'rezics:hasFile',
  'schema:associatedMedia',
  'schema:encodesCreativeWork',
  'rezics:partOfElement',
  'rezics:elementOf',
  'rezics:realizes',
  'rezics:usesElement',
  'rezics:usesAsset',
  'rezics:chapter',
  'rezics:usesMusic',
  'rezics:featuresWork',
  'rezics:galleryVideo',
  'rezics:galleryArtwork',
];
const focused = new Set([...sections, 'schema:isPartOf', 'schema:track', 'schema:recordingOf', 'schema:citation']);
export const workLinkProperty = (property: string) => focused.has(property);

export const childTypes: Record<string, string> = {
  'rezics:releaseOfSoftware': 'rezics:SoftwareRelease',
  'rezics:modelInFamily': 'rezics:AIModel',
  'rezics:releaseOfAIModel': 'rezics:AIModelRelease',
  'rezics:versionOfAsset': 'rezics:AssetVersion',
  'rezics:releaseOfPackage': 'rezics:PackageRelease',
  'rezics:elementOf': 'rezics:GameElement',
  'rezics:partOfElement': 'rezics:GameElement',
};
export type WorkList = { key: string; property: string; label: string; inbound: boolean; child?: string };

export function workLists(release: Vocabulary, type: string, locale: string, only?: string): WorkList[] {
  const definition = release.types[type];
  if (!definition) return [];
  const bases = new Set([type, ...definition.bases]);
  const result: WorkList[] = [];
  for (const property of sections) {
    const field = release.properties[property];
    if (!field?.relation || field.datatype !== 'wikibase-item' || (only && only !== property)) continue;
    const game = bases.has('schema:VideoGame');
    if (
      definition.properties.includes(property) &&
      (only || !(game && property === 'rezics:gamePart')) &&
      (property !== 'rezics:chapter' || type === 'rezics:DocumentWork')
    ) {
      result.push({ key: 'out:' + property, property, label: pickText(field.labels, locale).text, inbound: false });
    }
    if (
      only ||
      !field.relation.inverse ||
      field.relation.inverse === 'none' ||
      !field.targets?.some((target) => bases.has(target)) ||
      (game && ['rezics:editionOfGame', 'rezics:bundleOfGame', 'wdt:P8646'].includes(property))
    )
      continue;
    const child = childTypes[property];
    result.push({
      key: 'in:' + property,
      property,
      label: pickText(field.relation.inverseLabels ?? field.labels, locale).text,
      inbound: true,
      ...(child && release.types[child]?.properties.includes(property) ? { child } : {}),
    });
  }
  // Prefer the work's own contents or its direct parent over incidental uses in other works.
  const priority = (item: WorkList) => {
    if (only) return 0;
    if (item.inbound && item.child) return 0;
    if (item.property === 'rezics:usesMusic' && item.inbound && type.startsWith('schema:Music')) return 0;
    if (!item.inbound) return 1;
    return ['rezics:includedWork', 'rezics:packagesWork', 'rezics:featuresWork'].includes(item.property) ? 3 : 2;
  };
  return result.sort((a, b) => priority(a) - priority(b));
}
