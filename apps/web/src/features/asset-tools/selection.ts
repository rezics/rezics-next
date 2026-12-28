import { toolNames, tools, type Tool } from './catalogue';

/** Public facts from the record that opened A. Never a file identity. */
export type PreviewReference = ModelReference | SpriteReference;
export type ModelReference = {
  tool: 'model';
  versionLabel: { text: string; lang?: string | undefined };
  version: string;
  triangles: string;
};

export type SpriteReference = {
  tool: 'image';
  title: { text: string; lang?: string | undefined };
  version: string | undefined;
  width: number | undefined;
  height: number | undefined;
  columns: number | undefined;
  rows: number | undefined;
  frameCount: number | undefined;
  fps: string | undefined;
};

export function selectedTool(value: unknown): Tool {
  return typeof value === 'string' && Object.hasOwn(tools, value) ? (value as Tool) : 'model';
}

export function suggestedTool(kind: string | undefined, formats: Iterable<string>): Tool | undefined {
  if (kind === 'vfx') return 'particles';
  for (const format of formats) {
    const name = format.toLowerCase().split(';')[0]?.trim().replace(/^\./, '') ?? '';
    if (['model/gltf-binary', 'model/gltf+json', 'model/obj', 'model/stl', 'model/ply'].includes(name)) return 'model';
    if (name.startsWith('audio/')) return 'audio';
    const match = toolNames.find(
      (tool) =>
        tool !== 'particles' &&
        tools[tool].extensions.some((ext) => name === ext || (tool === 'image' && name === 'image/' + ext)),
    );
    if (match) return match;
  }
  if (!kind) return;
  if (['rig', 'animation', 'scene', 'model', 'prefab'].includes(kind)) return 'model';
  if (['art', 'icon', 'ui', 'sprite', 'texture', 'material', 'map'].includes(kind)) return 'image';
  if (['audio', 'voice'].includes(kind)) return 'audio';
}
