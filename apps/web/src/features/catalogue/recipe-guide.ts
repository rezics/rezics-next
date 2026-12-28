import { stepLocator } from '../../subject/step-locator';
import type { Method } from '../pages/recipe-publication/guide';

const key = 'rezics:recipe-step';

export function savedStep(owner: string, method: Method) {
  const raw = sessionStorage.getItem(key);
  if (!raw || raw.length > 2048) return;
  const entry = JSON.parse(raw);
  if (entry?.owner !== owner || entry.recipe !== method.recipe) return;
  if (entry.revision !== method.revision || entry.candidate !== method.candidate || entry.digest !== method.digest)
    return null;
  return stepLocator(entry.locator) ?? null;
}

export function rememberStep(owner: string, method: Method, locator?: string) {
  if (locator) {
    const { recipe, revision, candidate, digest } = method;
    sessionStorage.setItem(key, JSON.stringify({ owner, recipe, revision, candidate, digest, locator }));
  } else if (savedStep(owner, method) !== undefined) sessionStorage.removeItem(key);
}
