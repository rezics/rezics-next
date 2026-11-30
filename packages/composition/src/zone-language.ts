// SPDX-License-Identifier: Apache-2.0
import type { ZoneConfiguration } from './zone.ts';

export const UI_LOCALES = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'] as const;
export type ZoneLanguage = (typeof UI_LOCALES)[number];

/** Legacy order is explicit and independent of object insertion order or interface language. */
export function zonePrimaryLanguage(
  zone: Pick<ZoneConfiguration, 'labels' | 'primaryLanguage'>,
): ZoneLanguage | undefined {
  return zone.primaryLanguage ?? UI_LOCALES.find((language) => !!zone.labels[language]?.trim());
}

/** Consume only readable names. A null primary is withheld; only omission permits legacy fallback. */
export function pickZoneName(
  zone: { labels: ZoneConfiguration['labels']; primaryLanguage?: ZoneLanguage | null },
  requested: string,
): { text: string; lang?: string } {
  const language =
    UI_LOCALES.find((language) => language === requested && !!zone.labels[language]?.trim()) ??
    (zone.primaryLanguage && zone.labels[zone.primaryLanguage]?.trim() ? zone.primaryLanguage : undefined) ??
    (zone.primaryLanguage === undefined ? UI_LOCALES.find((language) => !!zone.labels[language]?.trim()) : undefined);
  return language ? { text: zone.labels[language]!, lang: language } : { text: '' };
}
