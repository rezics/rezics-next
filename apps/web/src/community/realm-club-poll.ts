import { m } from '../paraglide/messages.js';
import { communityPollMinOptions, type CommunityPollDraft } from '../threads/community-poll-draft';
import type { ScheduledEdition } from './reading-schedule';
import { realmClubLabels } from './realm-club-labels';

/** Use the same catalogue choices as the ordinary editable poll. Missing books leave an empty picker. */
export function nextBookPoll(books: readonly ScheduledEdition[]): CommunityPollDraft {
  const options: CommunityPollDraft['options'] = books.map(({ id, label }, key) => ({
    key,
    kind: 'subject',
    subject: {
      id,
      title: label || m.realm_reading_schedule_edition(),
      types: ['bf:Instance'],
      typeLabel: '',
      cover: null,
    },
  }));
  while (options.length < communityPollMinOptions)
    options.push({ key: options.length, kind: 'subject', subject: null });
  return { question: realmClubLabels().question, options, closesAt: '' };
}
