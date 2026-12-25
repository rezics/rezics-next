import { parseSettingsSnapshot, type DefaultMode } from '../../features/contexts/settings';

const names = {
  'archive-records': 'Archive records',
  'audio-credits': 'Audio credits',
  'book-club': 'Book club',
  broadcasts: 'Broadcast history',
  children: 'Children’s editions',
  credits: 'Film credits',
  editorial: 'Reading group',
  editions: 'Critical editions',
  games: 'Game preservation',
  historical: 'Historical titles',
  illustration: 'Illustration credits',
  interviews: 'Oral history',
  languages: 'Language variants',
  music: 'Concert recordings',
  periodicals: 'Periodical index',
  poetry: 'Poetry in translation',
  reprints: 'Reprint history',
  screen: 'Screen adaptations',
  stage: 'Theatrical releases',
  translations: 'Translation notes',
  'translations-study': 'Translation notes',
  unpublished: 'Unpublished manuscripts',
};

export function policyFixture(defaults: Record<string, DefaultMode>) {
  return {
    kind: 'ready' as const,
    snapshot: parseSettingsSnapshot('released-settings-digest', {
      contexts: Object.fromEntries(
        Object.entries(names).map(([id, en]) => [
          id,
          {
            labels: id === 'editorial' ? { en, ja: '読書会' } : { en },
            defaults,
          },
        ]),
      ),
      properties: {
        'schema:url': { labels: { en: 'URL' } },
        'core:description': { labels: { en: 'Description' } },
        'core:rating': { labels: { en: 'Rating' } },
      },
    })!,
  };
}
