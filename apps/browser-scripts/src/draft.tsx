import { useCallback, useLayoutEffect, useRef } from 'react';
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
import { bundledNamespace, sameRelease, starter, type Release } from './release';

export type Draft = { origin?: Release; initial: string; text: string };
export type Reset = 'clear' | 'discard' | Release;

export function startDraft(origin?: Release): Draft {
  const text =
    origin?.namespace === bundledNamespace
      ? origin.source.replace('@namespace rezics.com', '@namespace local').replace('@author REZICS', '@author Local')
      : (origin?.source ?? starter);
  return { origin, initial: text, text };
}

export function sameSource(a: Release, b: Release) {
  return sameRelease(a, b) && a.source === b.source;
}

function position(field: HTMLTextAreaElement) {
  return {
    start: field.selectionStart,
    end: field.selectionEnd,
    direction: field.selectionDirection,
    top: field.scrollTop,
    left: field.scrollLeft,
    page: window.scrollY,
  };
}

// The manager also unmounts the editor during non-destructive visits to the catalogue.
export function useEditorPosition(reviewing: boolean) {
  const field = useRef<HTMLTextAreaElement>(null);
  const saved = useRef<ReturnType<typeof position> | null>(null);
  const remember = useCallback(() => {
    if (field.current) saved.current = position(field.current);
  }, []);

  useLayoutEffect(() => {
    const input = field.current;
    const place = saved.current;
    if (!input || input.disabled || !place || reviewing) return;
    const frame = requestAnimationFrame(() => {
      input.focus({ preventScroll: true });
      input.setSelectionRange(place.start, place.end, place.direction);
      input.scrollTop = place.top;
      input.scrollLeft = place.left;
      window.scrollTo(0, place.page);
      saved.current = null;
    });
    return () => cancelAnimationFrame(frame);
  });

  return { field, remember, forget: () => (saved.current = null) };
}

export function DraftName({ origin }: { origin: Release }) {
  return (
    <bdi className="font-semibold text-foreground">
      {origin.name} · {origin.namespace} · {origin.version}
    </bdi>
  );
}

export function DraftDecision({
  action,
  origin,
  missing,
  cancel,
  confirm,
}: {
  action: Reset;
  origin?: Release;
  missing: boolean;
  cancel: () => void;
  confirm: () => void;
}) {
  const keep = useRef<HTMLButtonElement>(null);
  const clear = action === 'clear';
  const target = typeof action === 'object' ? action : undefined;
  return (
    <AlertDialog open onOpenChange={(open) => !open && cancel()}>
      <AlertDialogContent
        initialFocus={keep}
        finalFocus={false}
        className="max-h-[90dvh] overflow-y-auto wrap-anywhere"
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            {missing ? 'Release no longer available' : clear ? 'Clear the editor?' : 'Discard unsaved changes?'}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {missing ? (
              'Your draft is still here. Return to the catalogue to choose another release.'
            ) : (
              <>
                {origin ? (
                  <>
                    Your changes to <DraftName origin={origin} />
                  </>
                ) : (
                  'Your unsaved text'
                )}{' '}
                will be lost.{' '}
                {target ? (
                  <>
                    Open <DraftName origin={target} /> instead?
                  </>
                ) : clear ? (
                  'The editor will be empty.'
                ) : (
                  'Saved releases stay in your catalogue.'
                )}
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel ref={keep} className="ui-control">
            Keep editing
          </AlertDialogCancel>
          {!missing && (
            <AlertDialogAction className="ui-control" variant="destructive" onClick={confirm}>
              {target ? 'Discard and open' : clear ? 'Clear editor' : 'Discard draft'}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
