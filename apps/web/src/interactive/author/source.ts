import {
  InteractiveWebError,
  MAX_INTERACTIVE_EXPANDED_BYTES,
  MAX_INTERACTIVE_FILES,
  MAX_INTERACTIVE_SOURCE_BYTES,
  unpackInteractiveWeb,
  type InteractiveWebFile,
  type InteractiveWebInput,
} from '@rezics/interactive-web';

type Code = { html: string; css: string; js: string };
export type Workspace = Code | { files: readonly InteractiveWebFile[]; edits: ReadonlyMap<string, string> };
const panels = { 'index.html': 'html', 'editor.css': 'css', 'editor.js': 'js' } as const;

export function blankCode(): Code {
  return { html: '', css: '', js: '' };
}

function text(file: InteractiveWebFile) {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(file.bytes);
  } catch {
    throw new InteractiveWebError('invalid_source', file.path, 'Use UTF-8 text.');
  }
}

function workspace(files: readonly InteractiveWebFile[]): Workspace {
  const entry = files.find((item) => item.path === 'index.html');
  if (!entry) throw new InteractiveWebError('invalid_entry', 'index.html', 'Place index.html at the root.');
  if (files.length === 1) return { ...blankCode(), html: text(entry) };
  const css = files.find((file) => file.path === 'editor.css');
  const js = files.find((file) => file.path === 'editor.js');
  const marker = files.find((file) => file.path === 'rezics-editor.json');
  if (files.length === 4 && css && js && marker && text(marker) === '{"version":1}')
    return { html: text(entry), css: text(css), js: text(js) };
  // Validate before any file is selected for editing. Binary assets stay byte-for-byte unchanged.
  for (const file of files) if (editable(file)) text(file);
  return { files, edits: new Map() };
}

export function restoreWorkspace(zip: Uint8Array) {
  return workspace(unpackInteractiveWeb(zip));
}

/** Reject excess bytes and count before materializing selected files. Never insert the source into the DOM as HTML. */
export async function importWorkspace(files: File[], folder: boolean, signal: AbortSignal): Promise<Workspace> {
  const first = files[0];
  const zip = first && !folder && /\.zip$/i.test(first.name);
  const limit = zip ? MAX_INTERACTIVE_SOURCE_BYTES : MAX_INTERACTIVE_EXPANDED_BYTES;
  if (
    !first ||
    (!folder && files.length !== 1) ||
    files.length > MAX_INTERACTIVE_FILES ||
    files.reduce((sum, file) => sum + file.size, 0) > limit
  )
    throw new InteractiveWebError('limit_exceeded', first?.name ?? 'index.html', 'Use at most 128 files and 16 MiB.');
  if (!folder && !zip && !/\.html?$/i.test(first.name))
    throw new InteractiveWebError('invalid_entry', first.name, 'Select an HTML file or ZIP.');
  const root = first.webkitRelativePath?.split('/')[0];
  const selected: InteractiveWebFile[] = [];
  for (const file of files) {
    signal.throwIfAborted();
    if (folder && (!root || !file.webkitRelativePath.startsWith(root + '/')))
      throw new InteractiveWebError('invalid_path', file.name, 'Choose a single folder.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    signal.throwIfAborted();
    if (zip) return restoreWorkspace(bytes);
    selected.push({ path: folder ? file.webkitRelativePath.slice(root!.length + 1) : 'index.html', bytes });
  }
  return workspace(selected);
}

function editable(file: InteractiveWebFile) {
  return /\.(?:html|css|m?js|json|vtt)$/i.test(file.path);
}

export function sourceChoices(source: Workspace) {
  return 'files' in source
    ? source.files.filter(editable).map(({ path }) => ({ value: path, label: path }))
    : Object.entries(panels).map(([path, language]) => ({ value: path, label: language.toUpperCase() }));
}

export function sourceText(source: Workspace, path: string) {
  if (!('files' in source)) return source[panels[path as keyof typeof panels]];
  return source.edits.get(path) ?? text(source.files.find((file) => file.path === path)!);
}

export function writeSource(source: Workspace, path: string, value: string): Workspace {
  if (!('files' in source)) return { ...source, [panels[path as keyof typeof panels]]: value };
  return { files: source.files, edits: new Map(source.edits).set(path, value) };
}

export function sourceLimit(source: Workspace, path: string) {
  const used =
    'files' in source
      ? source.files.reduce(
          (sum, file) => sum + (file.path === path ? 0 : (source.edits.get(file.path)?.length ?? file.bytes.length)),
          0,
        )
      : Object.entries(panels).reduce((sum, [name, key]) => sum + (name === path ? 0 : source[key].length), 0);
  return Math.max(0, MAX_INTERACTIVE_EXPANDED_BYTES - used);
}

export function buildInput(source: Workspace): InteractiveWebInput {
  if (!('files' in source)) return source;
  const encoder = new TextEncoder();
  let total = 0;
  const files = source.files.map((file) => {
    const updated = source.edits.get(file.path);
    const bytes = updated === undefined ? file.bytes : encoder.encode(updated);
    total += bytes.length;
    if (total > MAX_INTERACTIVE_EXPANDED_BYTES)
      throw new InteractiveWebError('limit_exceeded', file.path, 'Use at most 16 MiB of source.');
    return { path: file.path, bytes };
  });
  return { files };
}
