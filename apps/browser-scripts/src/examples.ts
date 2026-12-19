import { readRelease } from './release';

export const examples = Object.values(
  import.meta.glob<string>('../examples/*.user.js', {
    eager: true,
    query: '?raw',
    import: 'default',
  }),
).map(readRelease);
