import { useLayoutEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { removeDirectoryBookmark } from '../../books/reader/native-passage-bookmarks';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { useOperation, type RecoveryObservation, type RecoveryObserver } from '../application';
import type { PassageKey } from './passage-directory-read';

type Props = {
  locale: Locale;
  target: PassageKey;
  name: string;
  publication: string;
  reference: string;
  observer: RecoveryObserver;
  session: RecoveryObservation;
  disabled: boolean;
  refresh: () => void;
};

export function RemoveDirectoryBookmark({
  locale,
  target,
  name,
  publication,
  reference,
  observer,
  session,
  disabled,
  refresh,
}: Props) {
  const allowed = useOperation('passage_bookmarks.remove');
  const [intent, setIntent] = useState<{ key: string; state: 'confirm' | 'sending' | 'uncertain' | 'rejected' }>();
  const pending = useRef<AbortController | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => () => pending.current?.abort(), []);
  const { subject, csrfToken } = session;
  if (!allowed || !subject || !csrfToken) return null;
  const options = { locale };
  const label = m.book_reader_bookmarks_remove({ name }, options);
  const busy = intent?.state === 'sending';
  async function submit() {
    if (!intent || !subject || !csrfToken || pending.current || disabled || observer.read() !== session) return;
    const controller = new AbortController();
    pending.current = controller;
    setIntent({ ...intent, state: 'sending' });
    const result = await removeDirectoryBookmark({
      data: { viewer: subject, locale, target, key: intent.key },
      headers: { 'X-CSRF-Token': csrfToken },
      signal: controller.signal,
    }).catch(() => 'uncertain' as const);
    pending.current = null;
    if (controller.signal.aborted || observer.read() !== session) return;
    if (result !== 'removed') return setIntent({ ...intent, state: result });
    setIntent(undefined);
    refresh();
  }
  return (
    <AlertDialog
      open={!!intent}
      onOpenChange={(open) => {
        if (!pending.current) setIntent(open ? { key: crypto.randomUUID(), state: 'confirm' } : undefined);
      }}
    >
      <AlertDialogTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            className="ui-control-sm text-muted-foreground"
          />
        }
        aria-label={label}
      >
        <Trash2 aria-hidden />
        {m.library_remove({}, options)}
      </AlertDialogTrigger>
      <AlertDialogContent initialFocus={cancel} className="max-h-[85dvh] overflow-y-auto wrap-anywhere">
        <AlertDialogTitle>{label}</AlertDialogTitle>
        <AlertDialogDescription>
          {publication} · <bdi dir="ltr">{reference}</bdi>
        </AlertDialogDescription>
        {intent?.state === 'uncertain' && <p role="alert">{m.book_reader_bookmark_uncertain({ name }, options)}</p>}
        {intent?.state === 'rejected' && <p role="alert">{m.feed_action_unavailable({}, options)}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancel} className="ui-control" disabled={busy}>
            {m.action_cancel({}, options)}
          </AlertDialogCancel>
          {intent?.state !== 'rejected' && (
            <AlertDialogAction
              variant="destructive"
              className="ui-control"
              disabled={busy}
              onClick={() => void submit()}
            >
              {intent?.state === 'uncertain' ? m.library_progress_retry({}, options) : m.library_remove({}, options)}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
