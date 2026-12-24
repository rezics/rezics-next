import type { FabricModInfo, MinecraftModFolderFile } from '@rezics/launcher-contract';

const runtime = new Set(['minecraft', 'java', 'fabricloader']);
const modId = /^[a-z][a-z0-9_-]{1,63}$/;
const safeRange = /^[^\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]{1,128}$/u;

// Optional diagnostic data must not change whether the host can identify a JAR.
export function fabricDeclarations(raw: Record<string, unknown>): FabricModInfo | undefined {
  if (
    raw.schemaVersion !== 1 ||
    (raw.environment !== undefined && raw.environment !== '*' && raw.environment !== 'client')
  )
    return;
  const provides: string[] = [];
  const requires: FabricModInfo['requires'] = [];
  if (Array.isArray(raw.provides)) {
    for (const id of raw.provides.slice(0, 128)) {
      if (typeof id === 'string' && modId.test(id) && !provides.includes(id)) provides.push(id);
    }
  }
  if (raw.depends && typeof raw.depends === 'object' && !Array.isArray(raw.depends)) {
    for (const [id, range] of Object.entries(raw.depends).slice(0, 128)) {
      if (!modId.test(id) || runtime.has(id)) continue;
      const versions: unknown[] = Array.isArray(range) ? range : [range];
      if (
        versions.length &&
        versions.length <= 16 &&
        versions.every((value): value is string => typeof value === 'string' && safeRange.test(value))
      ) {
        requires.push({ id, versions });
      }
    }
  }
  return { provides, requires };
}

// Look up top-level IDs only. The loader resolves nested JARs, version predicates and overrides.
export function fabricIndex(files: MinecraftModFolderFile[]) {
  const active = new Map<string, { name: string; version: string }>();
  const disabled = new Map<string, { name: string; version: string }>();
  const users = new Map<string, Set<string>>();
  for (const file of files) {
    if (file.status !== 'identified' || !file.fabric || file.state === 'ignored') continue;
    const providers = file.state === 'active' ? active : disabled;
    for (const id of [...file.ids, ...file.fabric.provides]) {
      if (!providers.has(id)) providers.set(id, { name: file.name, version: file.version });
    }
    if (file.state === 'active')
      for (const { id } of file.fabric.requires) {
        const names = users.get(id) ?? new Set<string>();
        if (names.size < 8) names.add(file.name);
        users.set(id, names);
      }
  }
  return (info: FabricModInfo, ids: string[]): FabricModInfo => {
    const requiredBy = [...new Set([...ids, ...info.provides].flatMap((id) => [...(users.get(id) ?? [])]))].slice(0, 8);
    const requires = info.requires.map(({ id, versions }) => {
      const found = active.get(id) ?? disabled.get(id);
      return { id, versions, ...(found && { match: { ...found, enabled: active.has(id) } }) };
    });
    return { provides: info.provides, requires, ...(requiredBy.length && { requiredBy }) };
  };
}
