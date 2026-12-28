import type { DesktopApi } from '../../shared/desktop';

/** Two pages of namesakes. The river survey has an older build below 25 previews. */
export function modBrowserFixture(): Partial<DesktopApi> {
  const projects = Array.from({ length: 26 }, (_, index) => ({
    id: 'atlas' + (index + 1),
    title: 'Trail atlas',
    summary: index === 25 ? 'River survey · Contours and crossings' : 'Woodland survey · Region ' + (index + 1),
  }));
  return {
    listInstalled: async () => [],
    readMinecraftModFolder: async () => ({ exists: false, files: [], duplicates: [] }),
    onModFolderChanged: () => () => {},
    async searchMods(_instance, query, cursor) {
      const hits = projects.filter(({ title }) => title.toLowerCase().includes(query.toLowerCase()));
      const start = Number(cursor ?? 0);
      return { items: hits.slice(start, start + 25), nextCursor: hits.length > start + 25 ? String(start + 25) : null };
    },
    async modVersions(_instance, projectId) {
      const title = 'Trail atlas';
      if (projectId !== 'atlas26') return [{ projectId, title, id: 'map1', version: '1.0', channel: 'release' }];
      return [
        ...Array.from({ length: 25 }, (_, index) => ({
          projectId,
          title: 'Trail atlas · River survey',
          id: 'beta' + (25 - index),
          version: '3.0-beta.' + (25 - index),
          channel: 'beta' as const,
        })),
        { projectId, title: 'River crossings', id: 'river22', version: '2.2', channel: 'release' },
        { projectId, title: 'Stone bridges', id: 'stone11', version: '1.1', channel: 'release' },
      ];
    },
  };
}
