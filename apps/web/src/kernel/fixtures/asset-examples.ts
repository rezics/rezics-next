import { assetCredit, assetLicense, assetSubject as subject, assetVersionRelations } from './asset-detail';
import type { CatalogueEntry } from './zone-catalogue';

export const assetZoneId = '0193cb00-0000-7000-8000-000000000015';
const artwork = (n: number) =>
  n >= 2000
    ? '0193d000-0000-7000-8000-' + String(n).padStart(12, '0')
    : '0193c100-0001-7000-8000-' + String(n).padStart(12, '0');

function asset(
  n: number,
  name: string,
  kind: string,
  description: string,
  collections: number,
  image?: number,
): CatalogueEntry {
  return {
    id: subject(n),
    type: 'rezics:CreativeAsset',
    labels: { en: name },
    collections,
    descriptions: { en: description },
    items: assetCredit(kind),
    values: { 'rezics:assetKind': kind, ...(n === 1 ? { 'rezics:assetSubtype': 'prop' } : {}) },
    ...(image ? { artwork: artwork(image) } : {}),
  };
}

function version(n: number, base: CatalogueEntry, revision: string, format: string): CatalogueEntry {
  return {
    id: subject(n),
    labels: base.labels,
    ...(base.artwork ? { artwork: base.artwork } : {}),
    type: base.type === 'rezics:Package' ? 'rezics:PackageRelease' : 'rezics:AssetVersion',
    items: {
      ...assetCredit(base.values?.['rezics:assetKind'] ?? ''),
      [base.type === 'rezics:Package' ? 'rezics:releaseOfPackage' : 'rezics:versionOfAsset']: [base.id],
      ...assetVersionRelations(n, format),
    },
    values: {
      ...base.values,
      ...assetLicense(format),
      'rezics:versionLabel': revision,
      'schema:encodingFormat': format,
    },
    descriptions: { en: revision + ' · ' + format + ' · ' + base.descriptions.en },
  };
}

const lantern = asset(1, 'Harbor lantern', 'model', 'Brass housing with a separate glass lens.', 2673, 2001);
const stone = asset(2, 'Breakwater stone', 'texture', 'Seamless wet stone, 2048 × 2048 px.', 1752, 2008);
const dock = asset(3, 'Ferry landing', 'scene', 'Harbor scene with a night lighting rig.', 681, 2010);
const bell = asset(4, 'Dockside bell', 'audio', 'Single brass bell, 48 kHz stereo.', 527, 2005);
const font = asset(5, 'Keeper’s log', 'font', 'Handwritten display lettering.', 880, 2007);
const pack: CatalogueEntry = {
  id: subject(201),
  type: 'rezics:Package',
  labels: { en: 'Harbor props' },
  descriptions: { en: 'Two lanterns, a brass compass and a folding map.' },
  artwork: artwork(2002),
  values: { 'rezics:packageKind': 'asset-pack' },
  items: { ...assetCredit('model'), 'rezics:includesAsset': [lantern.id] },
};

const works = [
  lantern,
  stone,
  dock,
  bell,
  font,
  asset(6, 'Archipelago chart', 'map', 'Hand-painted island map with six ports.', 1096, 2002),
  asset(7, 'Coastal cottage', 'prefab', 'Furnished stone cottage with removable roof.', 1630, 2003),
  asset(8, 'Fresnel lens', 'material', 'Tinted glass with brass trim.', 718, 2004),
  asset(9, 'Foam spray', 'vfx', 'Breaking wave particles, 3 second loop.', 1338, 2006),
  asset(10, 'Beacon sweep', 'animation', 'Rotating light, 180 frames.', 362, 2009),
  asset(11, 'Canal district', 'scene', 'Waterfront buildings and docks.', 1180, 2000),
  asset(12, 'Airship harbor', 'art', 'Layered sky and town background.', 426, 3),
  asset(13, 'Alpine express', 'sprite', 'Train and snow animation layers.', 951, 6),
  asset(14, 'Ember trail', 'vfx', 'Looping lantern particles.', 2099, 1),
  asset(15, 'Greenhouse lights', 'art', 'Orchard backdrop with two lighting states.', 1477, 8),
  asset(16, 'Summit patrol', 'rig', 'Humanoid rig for climbing poses.', 688, 9),
  asset(17, 'Wooden jetty', 'model', 'Modular timber platform.', 53),
] as const;

// The final two works have no disclosed exports. A version filter must leave them out.
export const exampleAssets: CatalogueEntry[] = [
  ...works,
  version(101, lantern, '1.2', 'GLB'),
  version(102, lantern, '1.2', 'FBX'),
  version(103, stone, '2.0', 'PNG'),
  version(104, dock, '3.1', 'model/gltf+json'),
  version(105, bell, '1.0', 'WAV'),
  version(106, font, '1.1', 'OTF'),
  version(107, works[5], '2.1', 'SVG'),
  version(108, works[6], '1.5', 'UNITY'),
  version(109, works[7], '1.0', 'BLEND'),
  version(110, works[8], '2.4', 'PNG'),
  version(111, works[9], '1.7', 'FBX'),
  version(112, works[10], '3.3', 'BLEND'),
  version(113, works[11], '1.6', 'PSD'),
  version(114, works[12], '1.1', 'PNG'),
  version(115, works[13], '2.3', 'PNG'),
  version(116, works[14], '2.8', 'PSD'),
  pack,
  version(301, pack, '2.0', 'ZIP'),
  version(302, pack, '1.0', 'ZIP'),
];
