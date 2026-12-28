import {
  canCompareReadingEditions,
  checkReadingCorrespondence,
  type EditionReading,
  type ReadingCorrespondence,
} from '@rezics/operations/resource';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers } from '@rezics/ui/short-identifier';
import { isNotFound } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../../resource-identifier';
import { LibraryDisclosureSummary } from '../../../disclosure-summary';
import { ChapterDestination } from '../../plan/destination';
import { readingDate, readingTarget } from '../../reading-schedule';
import { readSharedCollectionMember } from './guide-start-query';
import { readingSession } from './session-file';
import { savedSessions, sessionKey, type Session } from './session-notes';

const copy = {
  en: {
    compare: 'I read another edition',
    scope: 'Compare the stopping points before opening reactions. Your progress and challenges stay the same.',
    confirm: 'I read through this point in the other edition',
    matched: 'Confirmed for this reveal only',
    missing: 'Couldn’t verify both readings. Check your saved reading and try again.',
  },
  'zh-Hans': {
    compare: '我读的是其他版本',
    scope: '查看读后感前，请核对两个版本的阅读范围。阅读进度和挑战不会改变。',
    confirm: '我在另一个版本中已读到这里',
    matched: '仅为本次查看确认',
    missing: '无法核实这两项阅读。请检查已保存的阅读记录后重试。',
  },
  'zh-Hant': {
    compare: '我讀的是其他版本',
    scope: '查看讀後感前，請核對兩個版本的閱讀範圍。閱讀進度和挑戰不會改變。',
    confirm: '我在另一個版本中已讀到這裡',
    matched: '僅為本次查看確認',
    missing: '無法核實這兩項閱讀。請檢查已儲存的閱讀紀錄後再試。',
  },
  ja: {
    compare: '別の版で読んだ',
    scope: '感想を開く前に両方の版で読んだ範囲を確認してください。進捗やチャレンジは変わりません。',
    confirm: '別の版でここまで読みました',
    matched: '今回の表示に限り確認済み',
    missing: '両方の読書予定を確認できませんでした。保存した内容を確認してからもう一度お試しください。',
  },
  ko: {
    compare: '다른 판본으로 읽었어요',
    scope: '감상을 열기 전에 두 판본에서 읽은 범위를 비교하세요. 진도와 도전 과제는 바뀌지 않습니다.',
    confirm: '다른 판본에서 여기까지 읽었습니다',
    matched: '이번 열람에만 확인됨',
    missing: '두 읽기 항목을 확인할 수 없습니다. 저장한 기록을 확인하고 다시 시도하세요.',
  },
  de: {
    compare: 'Ich habe eine andere Ausgabe gelesen',
    scope:
      'Vergleiche die Lesestellen, bevor du die Reaktionen öffnest. Fortschritt und Leseziele bleiben unverändert.',
    confirm: 'Ich habe die andere Ausgabe bis hierhin gelesen',
    matched: 'Nur für diese Anzeige bestätigt',
    missing: 'Die Lesestellen konnten nicht geprüft werden. Prüfe deinen gespeicherten Eintrag und versuche es erneut.',
  },
  fr: {
    compare: 'J’ai lu une autre édition',
    scope: 'Comparez les deux passages avant de voir les réactions. Votre progression et vos défis restent inchangés.',
    confirm: 'J’ai lu jusqu’ici dans l’autre édition',
    matched: 'Confirmation valable pour cet affichage uniquement',
    missing: 'Impossible de vérifier les deux lectures. Vérifiez votre lecture enregistrée et réessayez.',
  },
  es: {
    compare: 'Leí otra edición',
    scope: 'Compara hasta dónde leíste antes de ver las reacciones. Tu progreso y tus retos no cambian.',
    confirm: 'Leí hasta aquí en la otra edición',
    matched: 'Confirmado solo para esta consulta',
    missing: 'No se pudieron verificar ambas lecturas. Revisa la lectura guardada y vuelve a intentarlo.',
  },
};

type Point = EditionReading & { stop: Session; subjectId: string };

async function readPoint(collectionId: string, memberId: string, signal: AbortSignal): Promise<Point | undefined> {
  try {
    const page = await readSharedCollectionMember({ data: { collectionId, memberId }, signal });
    const { subjectId, subject, destination, note } = page.member;
    if (!subjectId || subject?.id !== subjectId || destination?.state !== 'available') return;
    const target = readingTarget(note);
    const stop = target && readingSession(page, target);
    if (stop) return { stop, subjectId, destination, revision: page.collection.revision };
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

/** A single reveal uses one reviewed pair. The caller remounts on a new shelf, reader or discussion. */
export function EditionCorrespondence({
  current,
  revision,
  owner,
  onChange,
}: {
  current: Session;
  revision: number;
  owner: string | null;
  onChange: (confirmed: boolean) => void;
}) {
  const locale = getLocale();
  const text = copy[locale];
  const [choices, setChoices] = useState<Session[]>([]);
  const [open, setOpen] = useState(false);
  const [pair, setPair] = useState<ReadingCorrespondence<Point>>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    const rows = savedSessions(owner) ?? [];
    setChoices(
      rows
        .filter((row) => canCompareReadingEditions(current, row))
        .map(({ question: _question, finished: _finished, ...stop }) => stop),
    );
  }, [current, owner]);
  if (!choices.length) return failed ? <p role="alert">{text.missing}</p> : null;
  const peers = identityPeers(
    choices,
    (row) => row.id,
    (row) => [row.guide, row.title, row.chapter, row.day],
  );

  function cancel() {
    pending.current?.abort();
    setBusy(false);
    setFailed(false);
    setPair(undefined);
    onChange(false);
  }

  async function check(counterpart: Session) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    setBusy(true);
    setFailed(false);
    try {
      const result = await checkReadingCorrespondence(
        pair ? { kind: 'confirm', reviewed: pair } : { kind: 'review', current, revision, counterpart },
        readPoint,
        (collectionId, id) => savedSessions(owner)?.find((row) => row.collectionId === collectionId && row.id === id),
        signal,
      );
      if (signal.aborted) return;
      // A stale shelf hint must disappear once the public pair no longer supports it.
      if (!result) setChoices((rows) => rows.filter((row) => sessionKey(row) !== sessionKey(counterpart)));
      setPair(result);
      setFailed(!result);
      onChange(!!result?.confirmed);
    } catch {
      if (!signal.aborted) {
        setPair(undefined);
        setFailed(true);
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  if (pair?.confirmed)
    return (
      <div className="flex flex-wrap items-center gap-x-2">
        <span role="status">{text.matched}</span>
        <Button type="button" className="ui-control" variant="link" onClick={cancel}>
          {m.subject_compare_chapter_clear()}
        </Button>
      </div>
    );

  return (
    <details
      data-edition-correspondence
      onToggle={(event) => {
        if (event.target !== event.currentTarget) return;
        setOpen(event.currentTarget.open);
        if (!event.currentTarget.open) cancel();
      }}
    >
      <LibraryDisclosureSummary className="font-medium">{text.compare}</LibraryDisclosureSummary>
      {open && (
        <div className="space-y-2 pb-2">
          <p className="text-muted-foreground">{text.scope}</p>
          {pair ? (
            <>
              <ol className="divide-y border-y">
                {[pair.current, pair.counterpart].map(({ stop, destination, subjectId }) => (
                  <li key={sessionKey(stop)} className="py-2">
                    <p>
                      {stop.guide} · {stop.chapter} · {stop.title}
                    </p>
                    <ChapterDestination subjectId={subjectId} destination={destination} />
                    {pair.current.destination.holderTitle === pair.counterpart.destination.holderTitle && (
                      <ResourceIdentifier
                        value={destination.holderId}
                        peers={[pair.current.destination.holderId, pair.counterpart.destination.holderId]}
                      />
                    )}
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  className="ui-control h-auto whitespace-normal"
                  disabled={busy}
                  onClick={() => void check(pair.counterpart.stop)}
                >
                  {text.confirm}
                </Button>
                <Button type="button" className="ui-control" variant="ghost" onClick={cancel}>
                  {m.library_collection_cancel()}
                </Button>
              </div>
            </>
          ) : (
            <ul className="divide-y">
              {choices.map((row) => (
                <li key={sessionKey(row)} className="flex min-w-0 flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    className="ui-control h-auto min-w-0 justify-start px-0 text-start whitespace-normal"
                    variant="link"
                    disabled={busy}
                    onClick={() => void check(row)}
                  >
                    <span className="min-w-0 wrap-anywhere">
                      {row.guide} · {row.chapter} · {row.title} · {readingDate(row.day, locale)}
                    </span>
                  </Button>
                  {peers.has(row.id) && <ResourceIdentifier value={row.id} peers={peers.get(row.id)} />}
                </li>
              ))}
            </ul>
          )}
          {busy && <p role="status">{m.access_loading()}</p>}
          {failed && <p role="alert">{text.missing}</p>}
        </div>
      )}
    </details>
  );
}
