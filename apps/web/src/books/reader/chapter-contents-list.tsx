import type { ChapterPlacement } from './catalogue-chapters';
import { locales, type Locale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useId, type KeyboardEvent, type ReactNode, type Ref } from 'react';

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

export function contentsBranchKeyDown(event: KeyboardEvent<HTMLElement>, expanded: boolean, toggle: () => void) {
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
  const open = event.key === (getComputedStyle(event.currentTarget).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
  if (open === expanded) return;
  event.preventDefault();
  toggle();
}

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
            size="sm"
            ref={branch.triggerRef}
            type="button"
            variant="ghost"
            className="ui-control-sm w-full min-w-0 justify-start gap-2 px-2 text-start font-normal"
            aria-expanded={branch.expanded}
            aria-controls={branchId}
            disabled={branch.disabled}
            onClick={branch.toggle}
            onKeyDown={(event) => contentsBranchKeyDown(event, branch.expanded, branch.toggle)}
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

export function PlacementLabel({
  row,
  locale,
  ordinal,
}: {
  row: Pick<ChapterPlacement, 'position' | 'label' | 'lang'>;
  ordinal?: number | undefined;
  locale: Locale;
}) {
  const language = locales.find((code) => code === row.lang) ?? locale;
  const numbered =
    row.position &&
    row.label.replaceAll(' ', '') !==
      m.atlas_reader_chapter({ chapter: row.position }, { locale: language }).replaceAll(' ', '');
  return (
    <>
      {numbered && (
        <bdi className="min-w-6 max-w-2/5 shrink-0 text-end text-muted-foreground tabular-nums wrap-anywhere">
          {row.position}
        </bdi>
      )}
      <bdi lang={row.lang} className="min-w-0 underline underline-offset-4 wrap-anywhere">
        {row.label || m.subject_value_unlabelled({}, { locale })}
      </bdi>
      {ordinal && (
        <span className="max-w-1/3 shrink-0 text-xs font-normal text-muted-foreground wrap-anywhere">
          {m.literary_edition_chapters_entry({ number: ordinal }, { locale })}
        </span>
      )}
    </>
  );
}
