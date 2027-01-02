import { useSyncExternalStore } from 'react';
import { timePresentation } from '../../../subject/time-presentation';

export function calendarDay(value: unknown, locale: string) {
  const date = timePresentation(value, locale);
  return date.state === 'supported' && date.structuredDate?.length === 10 ? date.structuredDate : undefined;
}

const today = () => new Date().toISOString().slice(0, 10);

function subscribe(update: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(refresh, 86400000 - (Date.now() % 86400000));
  }
  function refresh() {
    update();
    schedule();
  }
  schedule();
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', refresh);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('pageshow', refresh);
  };
}

/** Catalogue dates are inclusive through the stated UTC day. */
export function useCalendarDay() {
  return useSyncExternalStore(subscribe, today, today);
}
