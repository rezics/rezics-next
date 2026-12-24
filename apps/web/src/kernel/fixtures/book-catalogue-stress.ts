import type { SubjectRead } from '@rezics/client';

type Subject = SubjectRead['subject'];
type Statement = Subject['statements'][string][number];

export const catalogueStressId = (n: number) => `0193b200-0000-7000-8000-${String(n).padStart(12, '0')}`;
export const catalogueStressVolume = (number: number) => `Volume ${String(number).padStart(2, '0')}`;
export const harborBook = { id: catalogueStressId(970_099), label: 'The Harbor Lanterns' };

export const novelCatalogueStress = {
  id: catalogueStressId(1),
  kind: 'novel',
  label: 'The Meridian Register',
  type: 'schema:BookSeries',
  volumeType: 'schema:Book',
  volumeCount: 25,
  chaptersPerVolume: 40,
} as const;

export const mangaCatalogueStress = {
  id: catalogueStressId(2),
  kind: 'manga',
  label: 'After the Last Tram',
  type: 'schema:ComicSeries',
  volumeType: 'schema:PublicationVolume',
  volumeCount: 8,
  chaptersPerVolume: 12,
} as const;

export type CatalogueStressSeries = typeof novelCatalogueStress | typeof mangaCatalogueStress;
export const catalogueStressSeries = [novelCatalogueStress, mangaCatalogueStress] as const;

export function catalogueStressVolumeSubject(series: CatalogueStressSeries, volume: number) {
  return {
    id: catalogueStressId((series.kind === 'novel' ? 100 : 200) + volume),
    label: `${series.label}, ${catalogueStressVolume(volume)}`,
  };
}

export function catalogueStressChapterTitle(series: CatalogueStressSeries, chapter: number): string {
  const titles = [
    'Northbound',
    'A name in the margin',
    'The long way through town',
    'First light',
    'At the end of the line',
    'Beyond the old crossing',
    'Rain at the station',
    'A map of the outer district',
  ];
  return `Chapter ${String(chapter).padStart(series.kind === 'novel' ? 4 : 2, '0')} · ${titles[(chapter - 1) % titles.length]}`;
}

export function catalogueStressPartLabel(part: number): string {
  return part === 1 ? 'Part I' : 'Part II';
}

export function isCatalogueStressSubject(id: string): boolean {
  return id.startsWith('0193b200-0000-7000-8000-');
}

export function catalogueStressSubjects(release: string): Subject[] {
  return catalogueStressSeries.flatMap((series) => {
    const subject = (id: string, label: string, type: string, membership?: Statement): Subject => ({
      id,
      type,
      revision: 1,
      release,
      context: '00000000-0000-8000-8000-000000000000',
      resolution: {},
      relationCounts: membership ? { 'wdt:P179': 1 } : {},
      labels: { en: label },
      descriptions: {},
      aliases: {},
      statements: membership ? { 'wdt:P179': [membership] } : {},
      sourceRecords: [],
    });

    const volumes = Array.from({ length: series.volumeCount }, (_, index) => {
      const { id, label } = catalogueStressVolumeSubject(series, index + 1);
      return subject(id, label, series.volumeType, {
        id: catalogueStressId((series.kind === 'novel' ? 300 : 400) + index),
        rank: 'normal',
        property: { id: 'wdt:P179', data_type: 'wikibase-item' },
        value: { type: 'value', content: series.id },
        qualifiers: [
          {
            property: { id: 'schema:position', data_type: 'string' },
            value: { type: 'value', content: String(index + 1) },
          },
        ],
        references: [],
        rezics: { release, revision: 1 },
      });
    });

    return [subject(series.id, series.label, series.type), ...volumes];
  });
}
