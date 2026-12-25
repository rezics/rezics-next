import { chooseLabel, languageRanges, type LibraryProfile } from '@rezics/definitions';
import type { NativeProgressPresentation } from '../../library/progress-reads';
import definitions from '../recorded/definitions-release.json';

const profiles = definitions.release.libraryProfiles;

/** These simulated sessions use the vocabulary of the retained release. Never look up a current Subject profile. */
export function recordedProgressPresentation(
  mode: string,
  unit: string,
  reader: Request | string,
  recording: NativeProgressPresentation['recording'] = { state: 'unavailable' },
  profileId: 'legacy-fixed-v1' | 'anime.series' = 'legacy-fixed-v1',
): NativeProgressPresentation {
  const profile = profiles[profileId] as unknown as LibraryProfile;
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
