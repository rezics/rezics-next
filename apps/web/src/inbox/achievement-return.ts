import { departedInboxReturn } from './inbox-return';

/** Only the original proof entry can return through this viewer's Inbox history. */
export function canReturnFromAchievement(router: object, key: string | undefined) {
  const receipt = departedInboxReturn(router);
  return !!key && receipt?.source === 'achievements' && receipt.achievementEntry === key && receipt.owner.isCurrent();
}
