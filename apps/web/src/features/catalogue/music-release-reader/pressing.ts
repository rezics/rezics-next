import { spoilerLevel } from '../../pages/shared';
import { albumEditionProperty } from '../music-reader';
import {
  musicReleaseMatchesAddress,
  sameMusicReleaseAddress,
  type MusicReleaseAddress,
  type MusicReleaseRead,
} from './model';

export type PressingPage = Extract<MusicReleaseRead, { ok: true }>;

export function currentPressing(
  page: PressingPage,
  address: MusicReleaseAddress,
  membership: string,
  album: string | null,
  threshold: number,
) {
  return (
    page.admitted &&
    musicReleaseMatchesAddress(page, address) &&
    sameMusicReleaseAddress(page.address, address) &&
    page.digest === address.expectedDigest &&
    page.public.subject.revision === address.expectedRevision &&
    page.facts.some(
      (fact) =>
        fact.property === albumEditionProperty &&
        fact.statements.some(
          (statement) =>
            statement.id === membership &&
            statement.property.id === albumEditionProperty &&
            statement.value.type === 'value' &&
            statement.value.content === album &&
            spoilerLevel(statement) <= threshold,
        ),
    )
  );
}
