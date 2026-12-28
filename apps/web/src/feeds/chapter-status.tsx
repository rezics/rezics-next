import { ArrowDown } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useMemo, useReducer, useState } from 'react';
import { useAccountSync } from '../account-sync';
import { chapterUpdateTarget } from '../books/reader/address';
import { watchedReplies } from '../inbox/watched-replies';
import { chapterWindowMarks, type ChapterMarks } from '../library/continue/chapter-marks';
import { chapterMarkSync } from '../library/continue/chapter-mark-sync';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { useOperationAdmission } from '../session/reader';
import type { Activity } from './model';

const find: Record<Locale, string> = {
  en: 'Find first unmarked chapter',
  'zh-Hans': '定位首个未标记的章节',
  'zh-Hant': '找到第一個未標記的章節',
  ja: '最初の未チェックの章へ',
  ko: '첫 번째 미표시 장 찾기',
  de: 'Erstes unmarkiertes Kapitel finden',
  fr: 'Trouver le premier chapitre non marqué',
  es: 'Buscar el primer capítulo sin marcar',
};

type Status = { key: string; marks: ChapterMarks | null };

export function useChapterStatus(viewer: string | undefined, entries: Activity[]) {
  const access = useOperationAdmission('progress_session.list');
  const [status, setStatus] = useState<Status>();
  // Tuning can rebuild the groups without changing the visible chapter window.
  const hrefs =
    viewer && access === 'available' ? entries.filter((entry) => entry.chapter).map((entry) => entry.href) : [];
  const key = hrefs.length ? JSON.stringify([viewer, hrefs]) : '';
  const owner = key ? viewer : undefined;
  const adapter = useMemo(() => (owner ? chapterMarkSync(owner) : null), [owner]);
  const [revision, received] = useReducer((n: number) => n + 1, 0);
  useAccountSync(adapter, received);
  useLayoutEffect(() => {
    setStatus(undefined);
    if (!viewer || !key) return;
    const [owner, addresses] = JSON.parse(key) as [string, string[]];
    const chapters = addresses.flatMap((href) => {
      const target = chapterUpdateTarget(href);
      return target ? [{ href, ...target }] : [];
    });
    if (!chapters.length) return;
    let request: AbortController | undefined;
    function refresh() {
      request?.abort();
      setStatus(undefined);
      if (document.visibilityState !== 'visible') return;
      request = new AbortController();
      const { signal } = request;
      void chapterWindowMarks(owner, chapters, signal).then((marks) => {
        if (!signal.aborted) setStatus({ key, marks });
      });
    }
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      request?.abort();
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [viewer, key, revision]);
  return status?.key === key ? status.marks : undefined;
}

export function ChapterStatus({
  entries,
  marks,
  locate,
}: {
  entries: Activity[];
  marks: ChapterMarks | null | undefined;
  locate: (item: Activity) => void;
}) {
  const locale = getLocale();
  const pending = entries.filter((item) => item.chapter && marks?.has(item.href) && marks.get(item.href) !== 'read');
  const first = pending[0];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      {marks === null && <span role="status">{m.chapterqueue_storage()}</span>}
      {first ? (
        <Button
          type="button"
          variant="link"
          className="ui-control gap-1 px-0 underline underline-offset-4"
          title={find[locale]}
          onClick={() => locate(first)}
        >
          {m.chapterqueue_left({ count: pending.length })}
          <span className="sr-only"> · {find[locale]}</span>
          <ArrowDown aria-hidden className="size-4" />
        </Button>
      ) : (
        marks && <span className="text-muted-foreground">{m.chapterqueue_left({ count: 0 })}</span>
      )}
      <a
        className="inline-flex min-h-11 items-center underline underline-offset-4"
        href={'/' + locale + '/inbox?selection=unread&kind=thread_watch'}
      >
        {watchedReplies[locale].filter}
      </a>
    </div>
  );
}
