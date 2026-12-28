import { createContext, useContext } from 'react';
import type { Locale, LocaleNavigationLocation } from './routing';

export type LocaleDepartureBlocker = (opener: HTMLElement | null) => boolean | Promise<boolean>;

export type LocaleNavigationContextValue = Readonly<{
  location: LocaleNavigationLocation;
  readCurrentLocation: () => LocaleNavigationLocation;
  navigate: (href: string, opener?: HTMLElement | null) => Promise<LocaleNavigationLocation>;
  revalidate: () => Promise<void>;
  commitLocale?: (locale: Locale) => Promise<void> | void;
  registerDepartureBlocker?: (blocker: LocaleDepartureBlocker) => () => void;
}>;

export const LocaleNavigationContext = createContext<LocaleNavigationContextValue | null>(null);

export function useLocaleNavigation() {
  return useContext(LocaleNavigationContext);
}
