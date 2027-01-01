import { useLocale } from '@rezics/ui/locale';

export type GameText = (english: string, simplified: string, traditional: string) => string;

const english: GameText = (text) => text;
const simplified: GameText = (_, text) => text;
const traditional: GameText = (_, __, text) => text;

export function gameText(locale: string): GameText {
  if (!/^zh(?:-|$)/iu.test(locale)) return english;
  return /-Hans(?:-|$)/iu.test(locale)
    ? simplified
    : /-(Hant|TW|HK|MO)(?:-|$)/iu.test(locale)
      ? traditional
      : simplified;
}

export function useGameText() {
  return gameText(useLocale().locale);
}
