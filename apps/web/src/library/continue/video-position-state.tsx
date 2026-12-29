import { SyncCapacityError, SyncRace } from '@rezics/account-sync/core';
import { encodeVideoPosition, videoPositionId, type VideoPosition } from '@rezics/operations/account-sync';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountSync, syncChanged } from '../../account-sync';
import { copy } from '../../account-sync/labels';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useRecoveryLifetime } from '../recovery-lifetime';
import { videoPositionCopy } from './video-position-copy';
import { positionLabel, readVideoPositions, videoPositionSync, type SavedVideo } from './video-position-sync';

type Target = Pick<VideoPosition, 'subjectId' | 'timelineId'>;
type Status = 'saved' | 'cleared' | 'changed' | 'invalid' | 'seek' | 'capacity' | 'unavailable';

export function usePositionOwner(address: string) {
  const scope = useRecoveryLifetime(address, getLocale());
  const [visit, setVisit] = useState({ scope, key: 0 });
  if (visit.scope !== scope) {
    setVisit({ scope, key: visit.key + 1 });
    return;
  }
  if (scope.subject && scope.csrfToken) return { scope, viewer: scope.subject, key: visit.key };
}

export type PositionOwner = NonNullable<ReturnType<typeof usePositionOwner>>;

/** Hold the exact reviewed value through confirmation. An arriving edit must never become the operand of Clear. */
export function useVideoPositions({ scope, viewer }: PositionOwner, target?: Target) {
  const locale = getLocale();
  const t = videoPositionCopy[locale];
  const adapter = useMemo(() => videoPositionSync(viewer), [viewer]);
  const [items, setItems] = useState<SavedVideo[]>();
  const [status, report] = useState<Status>();
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<{ item: SavedVideo; name: string }>();
  const pending = useRef<AbortController | null>(null);
  const saving = useRef<AbortController | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const location = useMemo(
    () => target && { subjectId: target.subjectId, timelineId: target.timelineId },
    [target?.subjectId, target?.timelineId],
  );

  const refresh = useCallback(() => {
    if (!scope.current() || saving.current) return;
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    const current = () => !request.signal.aborted && scope.current();
    void readVideoPositions(viewer, request.signal, location).then(
      (rows) => {
        if (current()) setItems(rows);
      },
      () => {
        if (current()) {
          setItems(undefined);
          report('unavailable');
        }
      },
    );
  }, [scope, viewer, location]);

  useEffect(() => {
    const retire = () => {
      pending.current?.abort();
      saving.current?.abort();
    };
    const detach = scope.onRetire(retire);
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      detach();
      retire();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [scope, refresh]);

  async function change(prior: SavedVideo | undefined, next: VideoPosition | null) {
    if (saving.current || !scope.current() || (!next && !prior)) return;
    pending.current?.abort();
    const command = new AbortController();
    saving.current = command;
    const current = () => !command.signal.aborted && scope.current();
    setBusy(true);
    report(undefined);
    try {
      const id = next ? await videoPositionId(viewer, next) : prior!.id;
      if (!current()) return;
      await adapter.apply(id, prior?.value ?? null, next ? encodeVideoPosition(next) : null, command.signal);
      syncChanged(viewer, adapter.area);
      if (current()) report(next ? 'saved' : 'cleared');
    } catch (error) {
      if (current())
        report(error instanceof SyncRace ? 'changed' : error instanceof SyncCapacityError ? 'capacity' : 'unavailable');
    } finally {
      saving.current = null;
      if (current()) {
        setBusy(false);
        refresh();
      }
    }
  }

  return {
    items,
    busy,
    change,
    report,
    clear: (trigger: HTMLButtonElement, item: SavedVideo, peers?: readonly string[]) => {
      if (!scope.current() || saving.current) return;
      opener.current = trigger;
      setReview({ item, name: positionLabel(item.row, peers) });
    },
    sync: <AccountSync adapter={adapter} onApplied={refresh} />,
    feedback: (
      <>
        <div
          ref={feedback}
          role="status"
          tabIndex={-1}
          className="rounded-sm text-sm text-muted-foreground empty:hidden focus-visible:outline-2 focus-visible:outline-ring"
        >
          {status === 'capacity' ? copy(locale, adapter.area).capacity : status && t[status]}
          {status === 'unavailable' && (
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => {
                report(undefined);
                refresh();
              }}
            >
              {m.library_progress_retry()}
            </Button>
          )}
        </div>
        <AlertDialog open={!!review} onOpenChange={(open) => !open && setReview(undefined)}>
          <AlertDialogContent
            initialFocus={cancel}
            finalFocus={() => (opener.current?.isConnected ? opener.current : feedback.current)}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>{t.clear}</AlertDialogTitle>
              <AlertDialogDescription className="grid gap-2 wrap-anywhere">
                <bdi className="font-medium text-foreground">{review?.name}</bdi>
                <span>{t.confirm}</span>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel type="button" ref={cancel}>
                {m.action_cancel()}
              </AlertDialogCancel>
              <AlertDialogAction
                type="button"
                variant="destructive"
                disabled={busy || !review}
                onClick={() => {
                  if (!review) return;
                  setReview(undefined);
                  void change(review.item, null);
                }}
              >
                {t.clear}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </>
    ),
  };
}
