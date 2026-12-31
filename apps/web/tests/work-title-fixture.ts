import type { Subject } from '../src/subject/read-contract';

export function work(): Subject {
  return {
    id: '0192f3a0-6c1e-7b2a-9d4e-000000000910',
    type: 'schema:VideoGame',
    labels: { ja: '海の物語', 'zh-Hant': '海的故事' },
    aliases: { ja: ['海の物語', '海ノ物語', '海の物語！'], fr: ['La mer', 'La mér'] },
    descriptions: {},
    statements: {},
  } as Subject;
}
