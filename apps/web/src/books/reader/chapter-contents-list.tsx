import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useId, type ReactNode, type Ref } from 'react';

export function ChapterContentsList({ children, start }: { children: ReactNode; start?: number }) {
  return (
    <ol role="list" start={start} className="grid min-w-0 divide-y divide-border/60">
      {children}
    </ol>
  );
}

type ChapterContentsBranch = {
  title: string;
  label?: string;
  showLabel?: boolean;
  expanded: boolean;
  disabled?: boolean;
  indent?: boolean;
  toggle: () => void;
  triggerRef?: Ref<HTMLButtonElement> | undefined;
  children: ReactNode;
};

export function ChapterContentsRow({
  occurrenceId,
  chapter,
  branch,
  unavailable,
}: {
  occurrenceId: string;
  chapter?: ReactNode;
  branch?: ChapterContentsBranch | undefined;
  unavailable?: ReactNode;
}) {
  const branchId = useId();
  return (
    <li data-occurrence={occurrenceId} className="grid min-w-0 gap-0.5 py-1">
      {chapter}
      {branch ? (
        <>
          <Button
            ref={branch.triggerRef}
            type="button"
            variant="ghost"
            className="h-auto min-h-11 w-full min-w-0 justify-start gap-2 px-2 text-start font-normal whitespace-normal sm:min-h-8"
            aria-expanded={branch.expanded}
            aria-controls={branchId}
            disabled={branch.disabled}
            onClick={branch.toggle}
            onKeyDown={(event) => {
              if (
                event.defaultPrevented ||
                event.nativeEvent.isComposing ||
                event.repeat ||
                event.altKey ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey ||
                (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
              )
                return;
              const open =
                event.key === (getComputedStyle(event.currentTarget).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
              if (open === branch.expanded) return;
              event.preventDefault();
              branch.toggle();
            }}
          >
            {branch.expanded ? (
              <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
            ) : (
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
            )}
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {branch.label ? (
                <span className={branch.showLabel ? undefined : 'sr-only'}>{branch.label} · </span>
              ) : null}
              <bdi>{branch.title}</bdi>
            </span>
          </Button>
          <div
            id={branchId}
            hidden={!branch.expanded}
            className={branch.indent === false ? 'min-w-0' : 'ms-3 min-w-0 border-s ps-2'}
          >
            {branch.expanded ? branch.children : null}
          </div>
        </>
      ) : null}
      {unavailable ? (
        <p data-availability="withheld" aria-disabled="true" className="px-2 py-3 text-sm text-muted-foreground">
          {unavailable}
        </p>
      ) : null}
    </li>
  );
}
