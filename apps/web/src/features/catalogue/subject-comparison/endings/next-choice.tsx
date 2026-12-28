import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { Labels } from './copy';
import { steps, type Candidate, type Edition } from './model';

type Props = {
  row: Candidate;
  title: ReactNode;
  name: string;
  changed: boolean;
  t: Labels;
  current: () => boolean;
  put: (row: Candidate) => void;
};

export function NextChoice({ row, title, name, t, current, put, changed }: Props) {
  const [open, setOpen] = useState(false);
  const [revealed, reveal] = useState<Edition>();
  const position = useRef<HTMLDivElement>(null);
  const edition = row.editions[row.active];
  // A check, edit or replacement creates a new edition, even when its labels are unchanged.
  const visible = open && !!edition && revealed === edition;
  useLayoutEffect(() => {
    const panel = position.current;
    if (open && panel) {
      panel.scrollTop = 0;
      panel.focus();
    }
  }, [open, visible]);
  if (!edition) return null;
  const { guide, path, done } = edition;
  const completed = done[path]!;
  const choices = steps(guide.paths[path]!);
  const complete = completed === choices.length;

  function advance(event: MouseEvent<HTMLButtonElement>) {
    // A double-click on Mark as done must not also reveal the following line.
    if (event.detail > 1 || !current() || !open || !edition || complete) return;
    if (visible) {
      reveal(undefined);
      const editions = [...row.editions];
      const next = [...done];
      next[path] = completed + 1;
      editions[row.active] = { ...edition, done: next };
      put({ ...row, editions });
    } else reveal(edition);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next && !current()) return;
        reveal(undefined);
        setOpen(next);
      }}
    >
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="ui-control-sm h-auto max-w-full whitespace-normal"
            aria-label={t.stepByStep + ' · ' + name}
          />
        }
      >
        {t.stepByStep}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        initialFocus={position}
        className="max-h-[90dvh] min-w-0 overflow-y-auto p-4 wrap-anywhere sm:p-6"
      >
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="flex flex-wrap gap-x-4 gap-y-1">
          <span>
            {t.version} {row.active + 1}/{row.editions.length}
          </span>
          <span>
            {t.branch} {path + 1}/{guide.paths.length}
          </span>
        </DialogDescription>
        <div
          ref={position}
          tabIndex={-1}
          role="status"
          className="max-h-[36dvh] space-y-2 overflow-y-auto overscroll-contain border-y py-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {choices.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {t.checked} {completed}/{choices.length}
            </p>
          )}
          <p className="whitespace-pre-wrap">
            {!choices.length ? (
              t.noChoices
            ) : complete ? (
              t.allChecked
            ) : visible ? (
              <span className="text-base font-medium">
                {completed + 1}. <bdi>{choices[completed]}</bdi>
              </span>
            ) : (
              t.choiceNotice
            )}
          </p>
        </div>
        {changed && <p className="text-sm text-muted-foreground">{t.saveStep}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!complete && (
            <Button type="button" className="ui-control h-auto max-w-full whitespace-normal" onClick={advance}>
              {visible ? t.markChoice : t.showChoice}
            </Button>
          )}
          <DialogClose render={<Button type="button" variant="outline" className="ui-control" />}>{t.close}</DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
