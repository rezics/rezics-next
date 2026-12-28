// SPDX-License-Identifier: Apache-2.0
import type { ZoneConfiguration } from './zone.ts';

export const UI_LOCALES = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'] as const;
export type ZoneLanguage = (typeof UI_LOCALES)[number];

/** Use only disclosed names. A withheld primary still permits a readable requested translation. */
export function pickZoneName(
  zone: { labels: ZoneConfiguration['labels']; primaryLanguage: ZoneLanguage | null },
  requested: string,
): { text: string; lang?: string } {
  const { labels, primaryLanguage } = zone;
  const language =
    UI_LOCALES.find((locale) => locale === requested && !!labels[locale]?.trim()) ??
    (primaryLanguage && labels[primaryLanguage]?.trim() ? primaryLanguage : undefined);
  return language ? { text: labels[language]!, lang: language } : { text: '' };
}
