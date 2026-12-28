import { getLocale, type Locale } from '../paraglide/runtime.js';

const reminder: Record<Locale, string> = {
  en: 'Ask my calendar to remind me one day before',
  'zh-Hans': '让日历提前一天提醒我',
  'zh-Hant': '讓行事曆提前一天提醒我',
  ja: '前日にカレンダーで通知を受け取る',
  ko: '하루 전에 캘린더 알림 받기',
  de: 'Mich im Kalender einen Tag vorher erinnern lassen',
  fr: 'Demander à mon calendrier de me le rappeler la veille',
  es: 'Pedir a mi calendario que me avise un día antes',
};

export function reminderLabel(): string {
  return reminder[getLocale()];
}
