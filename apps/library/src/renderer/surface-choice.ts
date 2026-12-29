import { extensionIdPattern, type SurfaceSlot } from '@rezics/launcher-contract';

export const standard = 'default';

export function surfaceKey(instance: string | undefined, slot: SurfaceSlot) {
  return 'rezics.launcher.surface.' + JSON.stringify([instance, slot]);
}

export function readChoice(key: string) {
  try {
    return window.localStorage.getItem(key) || standard;
  } catch {
    return standard;
  }
}

export function choiceProvider(id: string) {
  const [provider, local, extra] = id.split('/');
  if (provider && local && extra === undefined && extensionIdPattern.test(provider)) return provider;
}
