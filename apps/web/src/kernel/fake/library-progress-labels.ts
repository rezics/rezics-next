import { chooseLabel, languageRanges, type LibraryProfile, type LibraryProgressUnit } from '@rezics/definitions';
import type { NativeProgressPresentation, NativeProgressSession } from '../../library/activity/progress/progress-reads';
import definitions from '../recorded/definitions-release.json';

const profiles = definitions.release.libraryProfiles;

function historicalValue<T extends Pick<NativeProgressSession, 'presentation'>>({ presentation, ...value }: T) {
  return {
    ...value,
    ...(presentation && { presentation: { ...presentation, recording: { state: 'unavailable' } as const } }),
  };
}

/** The subject list shares the detail's retained meaning without its current recording advice. */
export function progressListSession<T extends Pick<NativeProgressSession, 'presentation' | 'measures'>>(session: T) {
  return {
    ...historicalValue(session),
    ...(session.measures && { measures: session.measures.map(historicalValue) }),
  };
}

// The simulated reading sessions include modes absent from today's Book profile.
// Their accepted chapter and volume vocabulary stays with these recordings.
const chapter = {
  id: 'chapter',
  labels: {
    de: 'Kapitel',
    en: 'chapter',
    es: 'capítulo',
    fr: 'chapitre',
    ja: '章',
    ko: '장',
    'zh-Hans': '章',
    'zh-Hant': '章',
  },
  countForms: {
    de: { one: 'Kapitel', other: 'Kapitel' },
    en: { one: 'chapter', other: 'chapters' },
    es: { one: 'capítulo', many: 'capítulos', other: 'capítulos' },
    fr: { one: 'chapitre', many: 'chapitres', other: 'chapitres' },
    ja: { other: '章' },
    ko: { other: '장' },
    'zh-Hans': { other: '章' },
    'zh-Hant': { other: '章' },
  },
};
const volume = {
  id: 'volume',
  labels: { de: 'Band', en: 'volume', es: 'tomo', fr: 'volume', ja: '巻', ko: '권', 'zh-Hans': '卷', 'zh-Hant': '卷' },
  countForms: {
    de: { one: 'Band', other: 'Bände' },
    en: { one: 'volume', other: 'volumes' },
    es: { one: 'tomo', many: 'tomos', other: 'tomos' },
    fr: { one: 'volume', many: 'volumes', other: 'volumes' },
    ja: { other: '巻' },
    ko: { other: '권' },
    'zh-Hans': { other: '卷' },
    'zh-Hant': { other: '卷' },
  },
};
const unit = (id: 'book.reading' | 'anime.series', unitId?: string) =>
  profiles[id].progress.allowed[0]!.units.find((unit) => !unitId || unit.id === unitId)! as LibraryProgressUnit;
const readingUnit = (
  vocabulary: Pick<LibraryProgressUnit, 'id' | 'labels' | 'countForms'>,
  completed = false,
): LibraryProgressUnit => ({
  id: vocabulary.id,
  labels: vocabulary.labels,
  ...(vocabulary.countForms && { countForms: vocabulary.countForms }),
  identity: { kind: completed ? 'session_local' : 'none' },
  structure: { kind: 'none' },
});

export const recordedReadingProfile: LibraryProfile = {
  id: 'fixture.reading',
  progress: {
    allowed: [
      {
        mode: 'scalar_amount',
        units: [
          unit('book.reading'),
          readingUnit(chapter),
          unit('anime.series'),
          readingUnit(volume),
          unit('book.reading', 'percent'),
        ],
      },
      { mode: 'cursor_position', units: [readingUnit(chapter)] },
      { mode: 'completed_units', units: [readingUnit(chapter, true), readingUnit(unit('anime.series'), true)] },
    ],
  },
};

/** These simulated sessions use the vocabulary of the retained release. Never look up a current Subject profile. */
export function recordedProgressPresentation(
  mode: string,
  unit: string,
  reader: Request | string,
  recording: NativeProgressPresentation['recording'] = { state: 'unavailable' },
  profileId:
    | 'fixture.reading'
    | 'book.reading'
    | 'anime.series'
    | 'anime.film'
    | 'video.work'
    | 'game.playing'
    | 'game.release' = 'fixture.reading',
): NativeProgressPresentation {
  const profile =
    profileId === 'fixture.reading' ? recordedReadingProfile : (profiles[profileId] as unknown as LibraryProfile);
  const original = profile.progress?.allowed.find((item) => item.mode === mode)?.units.find((item) => item.id === unit);
  if (!original) throw new Error('Missing recorded progress unit');
  const languages = languageRanges(typeof reader === 'string' ? reader : reader.headers.get('accept-language'));
  const label = chooseLabel(original.labels, languages)!;
  const forms = original.countForms?.[label.language as keyof typeof original.labels];
  return {
    meaning: 'known',
    unitLabel: label.value,
    unitLabelLanguage: label.language,
    ...(forms && { unitCountForms: forms }),
    ...(original.dimension && { dimension: original.dimension }),
    structure: 'unverified',
    recording,
  };
}
