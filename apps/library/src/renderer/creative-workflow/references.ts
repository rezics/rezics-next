// ComfyUI's graph format stores positional widgets. API exports name the same
// inputs. Only interpret known loader fields and explicit model declarations.
const loaders = new Map<string, [string, ...string[]]>([
  ['CheckpointLoaderSimple', ['checkpoints', 'ckpt_name']],
  ['CheckpointLoader', ['checkpoints', 'config_name', 'ckpt_name']],
  ['ImageOnlyCheckpointLoader', ['checkpoints', 'ckpt_name']],
  ['LoraLoader', ['loras', 'lora_name']],
  ['LoraLoaderModelOnly', ['loras', 'lora_name']],
  ['VAELoader', ['vae', 'vae_name']],
  ['UNETLoader', ['diffusion_models', 'unet_name']],
  ['CLIPLoader', ['text_encoders', 'clip_name']],
  ['DualCLIPLoader', ['text_encoders', 'clip_name1', 'clip_name2']],
  ['TripleCLIPLoader', ['text_encoders', 'clip_name1', 'clip_name2', 'clip_name3']],
  ['QuadrupleCLIPLoader', ['text_encoders', 'clip_name1', 'clip_name2', 'clip_name3', 'clip_name4']],
  ['CLIPVisionLoader', ['clip_vision', 'clip_name']],
  ['ControlNetLoader', ['controlnet', 'control_net_name']],
  ['DiffControlNetLoader', ['controlnet', 'control_net_name']],
  ['UpscaleModelLoader', ['upscale_models', 'model_name']],
  ['StyleModelLoader', ['style_models', 'style_model_name']],
]);

const aliases = new Map([
  ['unet', 'diffusion_models'],
  ['clip', 'text_encoders'],
  ['t2i_adapter', 'controlnet'],
]);

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function relative(value: unknown) {
  if (typeof value !== 'string' || value.length > 512 || /[:\p{Cc}\p{Cf}]/u.test(value)) return;
  const parts = value.replaceAll('\\', '/').split('/');
  if (parts.every((part) => part.trim() && part !== '.' && part !== '..')) return parts.join('/');
}

export type Reference = { path: string; source: 'loader' | 'declared' };
export type Workflow = { references: Reference[]; incomplete: boolean };

const invalid = 'Could not identify a ComfyUI graph. Choose a workflow or API prompt exported as JSON.';
export const fileLimit = 8 * 1024 * 1024;

export function readWorkflow(text: string): Workflow {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    throw new Error(invalid);
  }
  if (!record(root)) throw new Error(invalid);

  const refs = new Map<string, Reference>();
  let incomplete = false;
  function add(folder: unknown, name: unknown, source: Reference['source']) {
    const dir = relative(folder);
    const file = relative(name);
    if (!dir || !file) {
      incomplete = true;
      return;
    }
    const path = (aliases.get(dir) ?? dir) + '/' + file;
    if (!refs.has(path) || source === 'loader') refs.set(path, { path, source });
    if (refs.size > 512) throw new Error('More than 512 model references. Export a smaller workflow to inspect.');
  }

  function declarations(value: unknown) {
    if (!Array.isArray(value)) return;
    for (const entry of value) {
      if (record(entry)) add(entry.directory, entry.name, 'declared');
      else incomplete = true;
    }
  }

  function readLoader(type: string, values: unknown) {
    const spec = loaders.get(type);
    if (!spec) return;
    const [folder, ...keys] = spec;
    keys.forEach((key, i) => {
      if (key === 'config_name') return;
      const name: unknown = Array.isArray(values) ? values[i] : record(values) ? values[key] : undefined;
      if (type === 'VAELoader' && name === 'pixel_space') return;
      add(folder, name, 'loader');
    });
  }

  if (Array.isArray(root.nodes)) {
    const graphs = [root];
    for (const graph of graphs) {
      if (!Array.isArray(graph.nodes)) throw new Error(invalid);
      declarations(graph.models);
      for (const node of graph.nodes) {
        if (!record(node) || typeof node.type !== 'string') throw new Error(invalid);
        if (node.mode === 2 || node.mode === 4) continue;
        if (record(node.properties)) declarations(node.properties.models);
        readLoader(node.type, node.widgets_values);
      }
      const defs = graph.definitions;
      if (record(defs) && Array.isArray(defs.subgraphs)) {
        for (const sub of defs.subgraphs) if (record(sub)) graphs.push(sub);
      }
    }
  } else {
    const prompt = record(root.prompt) && typeof root.prompt.class_type !== 'string' ? root.prompt : root;
    const nodes = Object.values(prompt);
    if (!nodes.length) throw new Error(invalid);
    for (const node of nodes) {
      if (!record(node) || typeof node.class_type !== 'string' || !record(node.inputs)) throw new Error(invalid);
      readLoader(node.class_type, node.inputs);
    }
  }
  return { references: [...refs.values()], incomplete };
}

export type RequestedPath = {
  path: string;
  requestedBy: { file: string; source: Reference['source'] }[];
};

// readWorkflow has already normalized folders and kept one reference per path per file.
export function requestedPaths(items: (Workflow & { file: string })[]) {
  const paths = new Map<string, RequestedPath>();
  for (const { file, references } of items) {
    for (const { path, source } of references) {
      const entry = paths.get(path);
      if (entry) entry.requestedBy.push({ file, source });
      else paths.set(path, { path, requestedBy: [{ file, source }] });
    }
  }
  return [...paths.values()];
}

export type Inventory = { name: string; exact: Map<string, string>; byName: Map<string, string[]> };

// Store paths only for relevant filenames. Never retain File objects or open model data.
export function compareFolder(references: Pick<Reference, 'path'>[], paths: Iterable<string>): Inventory {
  const exact = new Map<string, string>();
  const byName = new Map<string, string[]>();
  const requested = new Set(references.map(({ path }) => path));
  const wanted = new Set(references.map(({ path }) => filename(path)));
  let name = '';
  for (const path of paths) {
    const slash = path.indexOf('/');
    if (slash <= 0) continue;
    name ||= path.slice(0, slash);
    const file = filename(path);
    if (!wanted.has(file)) continue;
    const local = path.slice(slash + 1);
    const parts = local.split('/');
    const key = parts[0] ?? '';
    parts[0] = aliases.get(key) ?? key;
    const canonical = parts.join('/');
    if (requested.has(canonical) && (!exact.has(canonical) || canonical === local)) exact.set(canonical, local);
    const matches = byName.get(file) ?? [];
    if (matches.length < 3) matches.push(local);
    byName.set(file, matches);
  }
  if (!name) throw new Error('No files to compare. Choose the models folder that contains the model subfolders.');
  return { name, exact, byName };
}

export function filename(path: string) {
  return path.slice(path.lastIndexOf('/') + 1).toLowerCase();
}
