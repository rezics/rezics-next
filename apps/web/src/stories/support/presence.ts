export const peopleControl = {
  control: 'inline-radio' as const,
  options: [0, 1, 2, 3, 4, 16, 128, 256, 500],
};

export type DiscussionCounts = { viewing: number; replying: number };

export const discussionControls = {
  viewing: { ...peopleControl, description: 'Readers included in the anonymous count.' },
  replying: { ...peopleControl, description: 'People replying, including replies to individual posts.' },
};

// Use the same bounded projection as the activity stream, even for a crowd.
const participants = [
  { accountId: '01930000-0000-7001-8000-000000000002', name: 'Muna' },
  { accountId: '01930000-0000-7001-8000-000000000003', name: 'Sonja' },
  { accountId: '01930000-0000-7001-8000-000000000004', name: 'Sam Rivera' },
];

export function replyingSample(count: number) {
  return { users: participants.slice(0, count), count };
}
