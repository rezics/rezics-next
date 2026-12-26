import { saveLimits } from '@rezics/narrata';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { cn } from '@rezics/ui/utils';
import { Bookmark, Pencil } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { narrataReaderCopy } from './reader-copy';
import type { GamebookSession, Reading } from './session';

export function VisitMarker({
  session,
  reading,
  step,
  disabled,
  compact,
  ending,
  onRemoved,
}: {
  session: GamebookSession;
  reading: Reading;
  step: number;
  disabled: boolean;
  compact?: boolean;
  ending: boolean;
  onRemoved?: (() => void) | undefined;
}) {
  const { locale } = session.scope;
  const copy = narrataReaderCopy(locale);
  const marker = reading.timeline.page.markers?.find((item) => item.step === step);
  const [draft, setDraft] = useState<string>();
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const form = useId();
  const open = draft !== undefined;
  const restoreFocus = useRef(false);
  const [saved, setSaved] = useState(false);
  useLayoutEffect(() => {
    if (open) {
      input.current?.focus();
      restoreFocus.current = true;
    } else if (restoreFocus.current && !disabled) {
      button.current?.focus();
      restoreFocus.current = false;
    }
  }, [open, disabled]);
  const close = () => {
    setDraft(undefined);
    setFailed(false);
  };
  async function save(name: string | null) {
    if (disabled) return;
    setFailed(false);
    if (await session.rename(step, name)) {
      if (name === null && onRemoved) {
        restoreFocus.current = false;
        onRemoved();
      }
      setSaved(name !== null);
      close();
    } else setFailed(true);
  }
  if (!reading.timeline.page.writable) return null;
  const label = marker ? copy.editMark : ending ? copy.nameEnding : copy.bookmark;
  return (
    <>
      <Button
        ref={button}
        type="button"
        variant="ghost"
        size={compact ? 'icon' : 'default'}
        className={cn(
          compact ? 'ui-touch-target shrink-0' : 'ui-control h-auto min-w-0 whitespace-normal',
          marker && 'text-teal-700 dark:text-teal-300',
        )}
        disabled={disabled}
        title={label}
        aria-label={
          compact
            ? label + ' · ' + copy.visit + ' ' + (step + 1)
            : marker?.name
              ? label + ' · ' + marker.name
              : undefined
        }
        aria-expanded={open}
        aria-controls={open ? form : undefined}
        onClick={() => {
          setSaved(false);
          if (open) close();
          else setDraft(marker?.name ?? '');
        }}
      >
        {ending && !compact && marker?.name ? (
          <Pencil aria-hidden />
        ) : (
          <Bookmark aria-hidden className={marker ? 'fill-current' : ''} />
        )}
        {!compact && (marker?.name ? <bdi className="wrap-anywhere">{marker.name}</bdi> : label)}
      </Button>
      <span className="sr-only" role="status">
        {saved && copy.markSaved}
      </span>
      {open && (
        <form
          id={form}
          className="grid min-w-0 basis-full grid-cols-1 gap-2 px-1 py-3 text-sm"
          onSubmit={(event) => {
            event.preventDefault();
            void save(draft.trim());
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.stopPropagation();
              close();
            }
          }}
        >
          <label className="grid min-w-0 gap-1">
            {copy.visitName}
            <Input
              ref={input}
              maxLength={saveLimits.name}
              value={draft}
              disabled={disabled}
              onChange={(event) => setDraft(event.currentTarget.value)}
            />
          </label>
          {failed && <p role="alert">{copy.markFailed}</p>}
          <div className="flex flex-wrap items-center gap-1">
            <Button type="submit" className="ui-control" disabled={disabled}>
              {m.favorites_save({}, { locale })}
            </Button>
            <Button type="button" variant="ghost" className="ui-control" onClick={close}>
              {m.action_cancel({}, { locale })}
            </Button>
            {marker && (
              <Button
                type="button"
                variant="link"
                className="ui-control ms-auto h-auto whitespace-normal text-muted-foreground"
                disabled={disabled}
                onClick={() => void save(null)}
              >
                {copy.removeMark}
              </Button>
            )}
          </div>
        </form>
      )}
    </>
  );
}
