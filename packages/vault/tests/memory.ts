import type { Persistence, Platform, Snapshot } from '../src/ports';

// Check the signatures of the ports each scenario implements. Unused ports stay absent.
export function testPlatform(ports: Persistence & Partial<Platform>): Platform {
  return ports as Platform;
}

export function storage() {
  let manifest: string | null = null;
  const blocks = new Map<string, string>();
  const patches: Snapshot[] = [];
  const reads: string[] = [];
  function current(expected: string) {
    if (expected !== manifest) throw Error('Snapshot changed.');
  }
  const host: Persistence = {
    async manifest() {
      return manifest;
    },
    async count(expected, prefix) {
      current(expected);
      return [...blocks.keys()].filter((k) => k.startsWith(prefix)).length;
    },
    async get(expected, keys) {
      current(expected);
      reads.push(...keys);
      return keys.filter((k) => blocks.has(k)).map((k) => [k, blocks.get(k)!]);
    },
    async scan(expected, prefix, after, limit, reverse, keysOnly) {
      current(expected);
      const keys = [...blocks.keys()]
        .filter((k) => k.startsWith(prefix) && (!after || (reverse ? k < after : k > after)))
        .sort();
      if (reverse) keys.reverse();
      const page = keys.slice(0, limit);
      if (!keysOnly) reads.push(...page);
      return page.map((k) => [k, keysOnly ? '' : blocks.get(k)!]);
    },
    async swap(expected, next, remove, clear = []) {
      if (expected !== manifest) return false;
      manifest = next.manifest;
      patches.push(next);
      for (const key of blocks.keys()) if (clear.some((prefix) => key.startsWith(prefix))) blocks.delete(key);
      for (const key of remove) blocks.delete(key);
      for (const [key, value] of next.records) blocks.set(key, value);
      return true;
    },
  };
  return { host, blocks, patches, reads };
}
