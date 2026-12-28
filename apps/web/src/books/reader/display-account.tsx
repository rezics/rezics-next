import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { AccountSync, syncChanged, useSyncEnabled, type SyncAdapter } from '../../account-sync';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { ReaderDisplayContext, type DisplayLayout } from './display-settings';
import { defaultBookDisplay, type BookDisplay } from './display-values';
import { decodeChoice, displayFields, readerDisplaySync, readerLayout } from './display-sync';
import { displaySyncCopy } from './display-sync-copy';

function setting(field: keyof BookDisplay, value: Partial<BookDisplay>) {
  const standard = m.book_reader_display_standard;
  const relaxed = m.book_reader_display_relaxed;
  switch (field) {
    case 'size':
      return [m.book_reader_display_size(), new Intl.NumberFormat(getLocale()).format(value.size!)];
    case 'width':
      return [
        m.book_reader_display_width(),
        value.width === 'narrow'
          ? m.book_reader_display_narrow()
          : value.width === 'wide'
            ? m.book_reader_display_wide()
            : standard(),
      ];
    case 'face':
      return [
        m.book_reader_display_face(),
        value.face === 'sans' ? m.book_reader_display_sans() : m.book_reader_display_serif(),
      ];
    case 'indent':
      return [
        m.book_reader_display_indent(),
        value.indent ? m.settings_notifications_on() : m.settings_notifications_off(),
      ];
    case 'spacing':
      return [
        m.book_reader_display_spacing(),
        value.spacing === 'auto' ? m.book_reader_display_auto() : m.book_reader_display_none(),
      ];
    case 'lineSpacing':
      return [m.book_reader_display_line_spacing(), value.lineSpacing === 'relaxed' ? relaxed() : standard()];
    case 'paragraphSpacing':
      return [m.book_reader_display_paragraph_spacing(), value.paragraphSpacing === 'relaxed' ? relaxed() : standard()];
    case 'punctuation':
      return [
        m.book_reader_display_punctuation(),
        value.punctuation === 'strict' ? m.book_reader_display_strict() : standard(),
      ];
  }
}

type Snapshot = {
  values: Partial<BookDisplay>;
  available: boolean;
};

export function ReaderAccountDisplay({ owner, children }: { owner: string; children: ReactNode }) {
  const session = useSession();
  const live = session.state === 'signed-in' && session.subject === owner;
  const enabled = useSyncEnabled(live ? owner : undefined, 'reader-display');
  const adapter = useMemo<SyncAdapter>(
    () => ({
      ...readerDisplaySync(owner),
      describe(id, value) {
        return setting(id as keyof BookDisplay, decodeChoice(id, value)).join(' · ');
      },
    }),
    [owner],
  );
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [revision, refresh] = useReducer((r: number) => r + 1, 0);
  const [message, report] = useState<'saved' | 'changed'>();
  const [review, setReview] = useState<{ account: Snapshot; browser: BookDisplay }>();
  const write = useRef(0);
  useLayoutEffect(() => {
    if (!enabled || !live) {
      write.current++;
      setSnapshot(undefined);
      setReview(undefined);
      report(undefined);
      return;
    }
    const request = new AbortController();
    const initial = write.current;
    void readerLayout(owner, request.signal)
      .then((values) => {
        if (!values || request.signal.aborted || write.current !== initial) return;
        setSnapshot({ values, available: true });
      })
      .catch(() => {
        if (!request.signal.aborted && write.current === initial) setSnapshot({ values: {}, available: false });
      });
    return () => request.abort();
  }, [owner, enabled, live, revision]);
  const copy = displaySyncCopy[getLocale()];
  const display = { ...defaultBookDisplay, ...snapshot?.values };
  function change(patch: Partial<BookDisplay>, copying = false) {
    if (!enabled || !live) return;
    const serial = ++write.current;
    setReview(undefined);
    report(undefined);
    const values = { ...snapshot?.values, ...patch };
    setSnapshot({ values, available: snapshot?.available ?? true });
    void readerLayout(owner, new AbortController().signal, (before) => {
      if (copying && displayFields.some((key) => before[key] !== snapshot?.values[key])) return false;
      return { ...before, ...patch };
    })
      .then((committed) => {
        if (committed) syncChanged(owner, 'reader-display');
        if (serial !== write.current) return;
        if (!committed) {
          report('changed');
          refresh();
        } else {
          setSnapshot({ values: committed, available: true });
          if (copying) report('saved');
        }
      })
      .catch(() => {
        if (serial === write.current) setSnapshot({ values, available: false });
      });
  }

  function controls(device: DisplayLayout) {
    const different = displayFields.filter((key) => display[key] !== device.display[key]);
    const canCopy = enabled && snapshot?.available && device.storageAvailable && different.length > 0;
    return (
      <div data-display-sync="" className="min-w-0 text-sm wrap-anywhere sm:col-span-2">
        <AccountSync
          adapter={adapter}
          explain={copy.consent}
          onApplied={() => {
            report(review ? 'changed' : undefined);
            setReview(undefined);
            refresh();
          }}
        />
        {enabled && <p className="max-w-prose text-muted-foreground">{copy.scope}</p>}
        {canCopy &&
          (review && review.account === snapshot && review.browser === device.display ? (
            <div className="mt-2 grid gap-2" data-display-review="">
              <p className="font-medium">{copy.review}</p>
              <ul className="space-y-1">
                {different.map((key) => {
                  const [label, before] = setting(key, display);
                  return (
                    <li key={key}>
                      {label} · {before} → <strong>{setting(key, device.display)[1]}</strong>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    // Copy only the differences the reader reviewed, never unrelated browser defaults.
                    const patch: Partial<BookDisplay> = { ...review.browser };
                    for (const key of displayFields) if (!different.includes(key)) delete patch[key];
                    change(patch, true);
                  }}
                >
                  {copy.confirm}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setReview(undefined)}>
                  {m.action_cancel()}
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2 h-auto max-w-full whitespace-normal"
              onClick={() => {
                report(undefined);
                if (snapshot) setReview({ account: snapshot, browser: device.display });
              }}
            >
              {copy.copy}
            </Button>
          ))}
        {enabled && message && (
          <p role="status" className="mt-1">
            {copy[message]}
          </p>
        )}
      </div>
    );
  }
  return (
    <ReaderDisplayContext.Provider
      value={
        live
          ? {
              layout: enabled ? { display, change, storageAvailable: snapshot?.available ?? true } : null,
              controls,
            }
          : null
      }
    >
      {children}
    </ReaderDisplayContext.Provider>
  );
}
