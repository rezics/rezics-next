import { saveLimits } from '@rezics/narrata';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { cn } from '@rezics/ui/utils';
import { Bookmark, Pencil } from 'lucide-react';
import { useRef, useState } from 'react';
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
  const open = draft !== undefined;
  const [saved, setSaved] = useState(false);
  const close = () => {
    setDraft(undefined);
    setFailed(false);
  };
  async function save(name: string | null) {
    if (disabled) return;
    setFailed(false);
    if (await session.rename(step, name)) {
      if (name === null && onRemoved) requestAnimationFrame(onRemoved);
      setSaved(name !== null);
      close();
    } else setFailed(true);
  }
  if (!reading.timeline.page.writable) return null;
  const label = marker ? copy.editMark : ending ? copy.nameEnding : copy.bookmark;
  const action = compact ? label + ' · ' + copy.visit + ' ' + (step + 1) : label;
  const namedAction = marker?.name ? action + ' · ' + marker.name : action;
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
        title={namedAction}
        aria-label={namedAction}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          setSaved(false);
          setDraft(marker?.name ?? '');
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
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto wrap-anywhere" initialFocus={input} finalFocus={button}>
          <DialogTitle className="pe-8">{namedAction}</DialogTitle>
          <form
            className="grid min-w-0 grid-cols-1 gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (draft !== undefined) void save(draft.trim());
            }}
          >
            <label className="grid min-w-0 gap-1">
              {copy.visitName}
              <Input
                ref={input}
                maxLength={saveLimits.name}
                value={draft ?? ''}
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
        </DialogContent>
      </Dialog>
    </>
  );
}
