import type { MusicCall } from '@rezics/client/music-library';
import type { AboutSearchInput, AboutSearchPage } from '@rezics/client/about-search';
import type { MusicRequest, MusicResponse } from '@rezics/operations/music';
import type { ExpectedReader } from '../session/expected-reader';

export type MusicAccess = { music: MusicCall; search: (input: AboutSearchInput) => Promise<AboutSearchPage> };

export class ReadFailure extends Error {
  constructor(readonly status: number) {
    super('Recording or search unavailable');
  }
}

export function browserAccess(reader: ExpectedReader | null): MusicAccess {
  const headers: Record<string, string> = reader ? { 'X-CSRF-Token': reader.expectedCredential } : {};
  async function music<K extends keyof MusicRequest>(
    operation: K,
    input: MusicRequest[K],
    key?: string,
  ): Promise<MusicResponse[K]> {
    if (!reader) throw new ReadFailure(401);
    const { musicOperation } = await import('./server');
    const result = await musicOperation({ headers, data: { reader, operation, input, ...(key && { key }) } });
    if (!result.ok) throw new ReadFailure(result.status);
    return result.value as MusicResponse[K];
  }
  return {
    music,
    async search(input) {
      const { aboutPage } = await import('./server');
      const result = await aboutPage({ headers, data: { reader, input } });
      if (!result.ok) throw new ReadFailure(result.status);
      return result.value;
    },
  };
}
