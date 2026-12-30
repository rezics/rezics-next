// Ordering hints only. Availability, units and validation always come from the current release.
const geometry = ['triangleCount', 'vertexCount', 'meshCount', 'materialCount', 'lodLevel', 'uvSetCount'];
const rig = ['boneCount', 'morphTargetCount', 'skinningMethod'];
const pixels = ['pixelWidth', 'pixelHeight', 'colorSpace', 'bitDepth', 'alphaMode'];
const motion = ['frameRate', 'frameCount', 'clipDuration', 'loopMode'];
const sheet = ['spriteColumns', 'spriteRows'];
const surface = ['textureChannel', 'textureCompression', 'shadingModel', 'renderPipeline', 'shaderLanguage'];
const effect = ['maxParticles', 'particleLifetime', 'emissionRate', 'simulationSpace', 'blendMode'];
const audio = [
  'sampleRate',
  'audioChannels',
  'bitDepth',
  'clipDuration',
  'audioCodec',
  'bpm',
  'loopMode',
  'loopStartFrame',
  'loopEndFrame',
];
const typography = ['fontFamily', 'fontWeight'];
const environment = ['projectionMode', 'renderPipeline'];
const byKind = new Map<string, string[]>([
  ['model', [...geometry, ...rig, 'usesRig', 'usesMaterial', 'usesTexture', 'animatedBy']],
  ['rig', [...rig, 'animatedBy']],
  ['animation', [...motion, 'usesRig', ...rig]],
  ['texture', ['textureChannel', ...pixels, 'textureCompression']],
  ['material', ['shadingModel', 'renderPipeline', 'usesTexture', 'usesShader', 'alphaMode', 'blendMode']],
  ['shader', ['shaderLanguage', 'renderPipeline', 'shadingModel', 'usesTexture']],
  ['sprite', [...sheet, ...pixels, ...motion, 'blendMode']],
  ['art', pixels],
  ['icon', pixels],
  ['font', typography],
  ['video', [...motion, ...pixels, 'audioCodec']],
  ['audio', audio],
  ['voice', audio],
  ['vfx', [...effect, 'renderPipeline', 'usesShader', 'usesTexture', ...motion]],
  ['ui', ['uiFramework', ...pixels, ...typography, ...motion]],
  ['map', [...environment, ...pixels]],
  ['scene', [...environment, ...geometry]],
  ['prefab', [...environment, 'scriptLanguage', ...geometry]],
  ['script', ['scriptLanguage']],
]);
const id = (name: string) => 'rezics:' + name;
const assetSpecifications = new Set(
  [
    'assetSubtype',
    'creationTool',
    ...geometry,
    ...rig,
    ...pixels,
    ...motion,
    ...sheet,
    ...surface,
    ...effect,
    ...audio,
    ...typography,
    ...environment,
    'scriptLanguage',
    'uiFramework',
  ].map(id),
);

export function assetSpecificationProperties() {
  return Array.from(assetSpecifications);
}

export function assetPriority(kind: unknown): string[] {
  return ['assetSubtype', ...(typeof kind === 'string' ? (byKind.get(kind) ?? []) : []), 'creationTool'].map(id);
}

export function orderAssetFilters<T extends { property: string }>(roster: T[], kinds: readonly string[] | undefined) {
  if (kinds?.length !== 1) return roster;
  const order = ['type', 'rezics:assetKind', 'schema:encodingFormat', 'rezics:licenseName', ...assetPriority(kinds[0])];
  const rank = (entry: T) => {
    const index = order.indexOf(entry.property);
    return index < 0 ? order.length : index;
  };
  return [...roster].sort((a, b) => rank(a) - rank(b));
}
