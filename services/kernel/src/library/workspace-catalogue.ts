import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { checkSubjectInput } from '@rezics/definitions/validate';
import type { WorkspaceItem } from './workspace-contract.ts';
import { invalid } from './workspace-access.ts';

// Only explicitly supplied records enter the private workspace. No upload creates public
// Subjects or resolves private IDs against Global. Recompute all links from the native shape.
export function privateCatalogue(source: string | undefined) {
  if (source === undefined) return null;
  try {
    if (Buffer.byteLength(source) > 262144) return invalid();
    const data = JSON.parse(source);
    if (
      data.release !== bundledDigest ||
      !Array.isArray(data.records) ||
      !data.records.length ||
      data.records.length > 512
    )
      return invalid();
    const types = new Map<string, string>();
    const records = data.records.map((entry: { id: string; item: { type: string } }) => {
      const { id, item } = entry;
      if (
        typeof id !== 'string' ||
        !id ||
        id.length > 128 ||
        types.has(id) ||
        !Object.hasOwn(bundledRelease.types, item.type)
      )
        return invalid();
      types.set(id, item.type);
      return { id, item };
    });
    for (const { item } of records) {
      const { violations, targets } = checkSubjectInput(item, bundledRelease);
      if (violations.length) return invalid();
      for (const target of targets) {
        const actual = types.get(target.id);
        if (
          !actual ||
          !target.targets.some((kind) => actual === kind || bundledRelease.types[actual]?.bases.includes(kind))
        )
          return invalid();
      }
    }
    const content = JSON.stringify({ release: bundledDigest, records });
    if (Buffer.byteLength(content) > 262144) return invalid();
    return content;
  } catch {
    return invalid();
  }
}
export function validateItem(item: WorkspaceItem) {
  if (
    !item.title.trim() ||
    !item.version.trim() ||
    !item.kind.trim() ||
    !item.terms.trim() ||
    [...item.projects, ...item.tags].some((v) => v.trim() !== v || !v) ||
    new Set(item.files.map((f) => f.sha256)).size !== item.files.length ||
    new Set(item.files.map((f) => f.name.toLowerCase())).size !== item.files.length
  )
    return invalid();
}
