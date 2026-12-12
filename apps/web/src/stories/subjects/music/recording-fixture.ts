import { releaseDigest } from '@rezics/definitions';
import { recordingType } from '../../../features/catalogue/recording-reader/model';
import { readRecordingRelease, type RecordingReleaseRead } from '../../../features/catalogue/recording-reader/read';
import { connectionReturnHref } from '../../../features/pages/subject-visit-navigation';
import { albumFixture, albumId, artistId } from '../../../kernel/fake/catalogue-album-profile';

export const recordingId = '00000000-0000-4000-8000-00000000a106';

export function recordingFixture(locale: string, admitted = true) {
  const { publicRead, release, client } = albumFixture('ready', locale);
  const { subject } = publicRead;
  subject.id = recordingId;
  subject.type = recordingType;
  subject.labels = {
    en: 'Harbour at low tide — live at Harbor Stage',
    ja: '潮のひいた港 — ハーバーステージでのライブ',
  };
  delete subject.statements['wdt:P361'];
  const ensemble = publicRead.related[artistId]!;
  ensemble.labels = {
    ...ensemble.labels,
    en: 'The Harbour Ensemble — international recording archive, restoration collective, and performance catalogue of the North Pacific Chamber Music Society and the Maritime Arts Festival at Harbor Stage',
  };
  if (!admitted) {
    delete release.types[recordingType];
    subject.release = releaseDigest(release);
    subject.statements = {};
  }
  const loadRelease = async (digest: string): Promise<RecordingReleaseRead> => {
    if (digest !== subject.release) return { ok: false, reason: 'unavailable' };
    return admitted ? readRecordingRelease(client, digest) : { ok: true, digest, release };
  };
  return {
    publicRead,
    loadRelease,
    path: `/subjects/${recordingId}/harbour-recording`,
    returnTo: connectionReturnHref(albumId, 'Harbour sessions', locale),
  };
}
