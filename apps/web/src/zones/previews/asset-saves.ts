import { useEffect, useState } from 'react';
import type { assetDiscovery } from './assets-data';

// Sample bookmarks never go through the signed-in reader or the native Library.
const key = 'rezics.preview.assets.versions.v1';
export function useAssetSamples(catalogue: ReturnType<typeof assetDiscovery>) {
  const [saved, setSaved] = useState(
    () => new Set(catalogue.picks.filter((_, i) => i % 5 === 4).map((work) => work.versions[0]!.id)),
  );
  useEffect(() => {
    const read = () => {
      try {
        const data: unknown = JSON.parse(window.localStorage.getItem(key) ?? 'null');
        if (!Array.isArray(data)) return;
        const keys = new Set(data);
        setSaved(
          new Set(catalogue.assets.flatMap((work) => work.versions.filter((v) => keys.has(v.id)).map((v) => v.id))),
        );
      } catch {
        // Disabled storage leaves this mounted sample usable.
      }
    };
    read();
    const listener = (event: StorageEvent) => {
      if (event.key === key) read();
    };
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  }, [catalogue]);
  function toggle(id: string) {
    const next = new Set(saved);
    if (!next.delete(id)) next.add(id);
    setSaved(next);
    try {
      window.localStorage.setItem(key, JSON.stringify([...next]));
    } catch {
      /* memory only */
    }
  }
  return { saved, toggle };
}
