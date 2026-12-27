import type { AtlasDetail, AtlasSelection } from '@rezics/document/atlas';
import { createContext, useContext } from 'react';
import { useAtlasDetail, type Remote } from './api';
import { matchesRelease, releaseQuery } from './embed-model';

// A locally rehearsed release is self-contained. A missing atlas must never fall through to a live read.
const Releases = createContext<readonly AtlasDetail[] | null>(null);
export const AtlasReleasePreview = Releases.Provider;

export function useAtlasRelease(selection: AtlasSelection | null): Remote<AtlasDetail> & { prepared?: true } {
  const prepared = useContext(Releases);
  const remote = useAtlasDetail(prepared || !selection ? null : releaseQuery(selection));
  if (!selection) return remote;
  if (prepared) {
    const data = prepared.find((item) => matchesRelease(selection, item)) ?? null;
    return { ...remote, prepared: true, data, status: data ? 'ready' : 'unavailable' };
  }
  return remote.data && !matchesRelease(selection, remote.data)
    ? { ...remote, status: 'unavailable', data: null }
    : remote;
}
