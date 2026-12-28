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
export type Reset = 'clear' | 'discard' | 'starter' | Release;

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
export function useEditorPosition(draft: Draft | undefined, reviewing: boolean) {
  const field = useRef<HTMLTextAreaElement>(null);
  const saved = useRef<ReturnType<typeof position> | null>(null);
  const remember = useCallback(() => {
    if (field.current) saved.current = position(field.current);
  }, []);
  function begin() {
    saved.current = {
      start: 0,
      end: 0,
      direction: 'none',
      top: 0,
      left: 0,
      page: field.current ? window.scrollY : 0,
    };
  }

  useLayoutEffect(() => {
    if (!draft) {
      saved.current = null;
      return;
    }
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

  return { field, remember, begin };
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
  const choice =
    typeof action === 'object'
      ? {
          label: 'Discard and open',
          detail: (
            <>
              Open <DraftName origin={action} /> instead?
            </>
          ),
        }
      : {
          clear: { label: 'Clear editor', detail: 'The editor will be empty.' },
          starter: { label: 'Use starter', detail: 'The starter will replace your draft.' },
          discard: { label: 'Discard draft', detail: 'Saved releases stay in your catalogue.' },
        }[action];
  return (
    <AlertDialog open onOpenChange={(open) => !open && cancel()}>
      <AlertDialogContent
        initialFocus={keep}
        finalFocus={false}
        className="max-h-[90dvh] overflow-y-auto wrap-anywhere"
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            {missing
              ? 'Release no longer available'
              : action === 'clear'
                ? 'Clear the editor?'
                : 'Discard unsaved changes?'}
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
                  'Your unsaved changes'
                )}{' '}
                will be lost. {choice.detail}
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
              {choice.label}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
