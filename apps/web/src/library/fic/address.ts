import { routedIdPattern } from '../../paths/address';

const id = new RegExp('^' + routedIdPattern + '$');
export type FicStart = {
  subject?: string;
  character?: string;
  post?: string;
  realm?: string;
  task?: 'transfer' | 'ask';
};
const pins = ['subject', 'character', 'post', 'realm'] as const;

export function ficQuery(start: FicStart) {
  const search = new URLSearchParams({ view: 'fic' });
  for (const key of pins) {
    const value = start[key];
    if (value) {
      search.set(key, value);
      return search.toString();
    }
  }
  if (start.task) search.set('task', start.task);
  return search.toString();
}

/** At most one public selector. Never carry a reader, a private item, a source link or a filter in a URL. */
export function ficAddress(search: Record<string, unknown>): ({ view: 'fic' } & FicStart) | undefined {
  const keys = Object.keys(search).filter((key) => key !== 'view');
  if (search.view !== 'fic' || keys.length > 1) return;
  if (!keys.length) return { view: 'fic' };
  if (keys[0] === 'task' && (search.task === 'transfer' || search.task === 'ask'))
    return { view: 'fic', task: search.task };
  for (const key of pins) {
    const value = search[key];
    if (keys[0] === key && typeof value === 'string' && id.test(value)) return { view: 'fic', [key]: value };
  }
}
