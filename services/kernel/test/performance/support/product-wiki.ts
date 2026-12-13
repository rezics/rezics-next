import type { CommunityDriver, Fixture } from '../../../../../specs/community-driver.ts';
import {
  correctCharacter,
  createCharacterWork,
  grantCharacterContribution,
  readCharacter,
  selectStatement,
} from '../../community/character-journey.ts';
import { adoptCharacter } from '../../community/character-realm.ts';
import { settleJourneyEffects } from './settle-journey-effects.ts';

/** Prepare the three Character Overviews from one cited work and two independent editorial decisions. */
export async function productWiki(driver: CommunityDriver, fixture: Fixture) {
  const { owner, subjectOwner } = fixture;
  const { characterId: id, workId, statementId } = await createCharacterWork(driver, subjectOwner);
  const work = await readCharacter(driver, workId);
  const credits = work.statements['schema:character'];
  const credit = credits?.[0];
  if (credits?.length !== 1 || !credit || credit.value.content !== id)
    throw new Error('The fixture Book must credit the selected Character exactly once');

  async function adopt(title: string) {
    const { realm } = await adoptCharacter(driver, owner, id, title);
    return { realmId: realm.realmId, contextId: realm.contextId, title: realm.title };
  }
  const inherited = await adopt('Reading club');
  const pinned = await adopt('Character archive');
  // The local choice must precede the correction, even while it still displays the Global value.
  await selectStatement(driver, id, owner, pinned.contextId, statementId);
  await grantCharacterContribution(driver, subjectOwner, owner);
  await settleJourneyEffects();
  const candidate = await correctCharacter(driver, id, owner, subjectOwner);
  await settleJourneyEffects();

  return { id, workId, creditId: credit.id, statementId, candidate, inherited, pinned };
}
