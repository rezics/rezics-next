import type { ReadingLayout } from './reading-layout';
import type { useReaderControls } from './reading-controls';
import './reading-canvas.css';
import type { KeyboardEvent, ReactNode, Ref, SyntheticEvent } from 'react';

type ReaderWorkspaceProps = {
  chapter: boolean;
  exit?: ReactNode;
  rootRef: Ref<HTMLElement>;
  headingId: string;
  headingRef: Ref<HTMLHeadingElement>;
  title: ReactNode;
  titleNote?: string | null;
  titleNoteAction?: ReactNode;
  titleLabel?: ReactNode;
  identity?: ReactNode;
  contents?: ReactNode;
  controls?: ReactNode;
  renderChapter?: ((heading: ReactNode) => ReactNode) | undefined;
  layout?: ReadingLayout;
  gestures?: ReturnType<ReturnType<typeof useReaderControls>['gestures']>;
  readingPosition?: ReactNode;
  children: ReactNode;
  busy: boolean;
  locale: string;
  mobileToolsHidden: boolean;
};

/** Leave drafts and pending work mounted when a reader dismisses an open panel. */
export function dismissReadingDisclosure(event: KeyboardEvent<HTMLElement>) {
  if (event.defaultPrevented || event.nativeEvent.isComposing || event.key !== 'Escape') return;
  const panel = event.target instanceof Element ? event.target.closest<HTMLDetailsElement>('details[open]') : null;
  if (!panel || !event.currentTarget.contains(panel)) return;
  event.preventDefault();
  panel.open = false;
  panel.querySelector<HTMLElement>(':scope > summary')?.focus();
}

/** Leave portalled dialogs and the selected quotation under the control of their opener. */
export function dismissOtherReadingPanel(event: SyntheticEvent<HTMLElement>) {
  const root = event.currentTarget;
  const target = event.target;
  if (!(target instanceof Element) || !root.contains(target)) return;
  if (event.type === 'focus' && target.hasAttribute('data-block-id')) return;
  const panel = root.querySelector<HTMLDetailsElement>(
    ':scope > [data-reading-bar] :is(details[name], [data-slot=checkpoint-panel])[open]',
  );
  if (panel && !panel.contains(target) && !target.closest('[data-open-outline]')) panel.open = false;
}

/** Fit the focused control or a new receipt inside Tools without scrolling the chapter. */
export function revealReadingTool(element: HTMLElement | null) {
  const panel = element?.closest<HTMLElement>('[data-reader-panel]');
  if (!element || !panel || !element.closest('details')?.open) return;
  const bounds = panel.getBoundingClientRect();
  const row = element.getBoundingClientRect();
  const above = row.top - bounds.top - 4;
  const below = row.bottom - bounds.bottom + 8;
  panel.scrollTop += Math.min(above, Math.max(0, below));
}

/** Wide media can use the full canvas while the controls keep a single measure. */
export function ReaderWorkspace({
  chapter,
  exit,
  rootRef,
  headingId,
  headingRef,
  title,
  titleNote,
  titleNoteAction,
  titleLabel,
  identity,
  contents,
  controls,
  renderChapter,
  layout,
  gestures,
  readingPosition,
  children,
  busy,
  locale,
  mobileToolsHidden,
}: ReaderWorkspaceProps) {
  const titleNoteId = titleNote ? `${headingId}-note` : undefined;
  const position = readingPosition ? (
    <div
      data-slot="reading-position"
      data-pinned={chapter}
      data-reading-bar={chapter || undefined}
      onKeyDown={dismissReadingDisclosure}
      className={`mx-auto flex w-full min-w-0 flex-wrap items-center sm:gap-x-1 bg-background py-0.5 wrap-anywhere scroll-mt-[var(--shell-header-height,0px)] ${
        chapter ? 'min-h-12 border-b border-border/60 text-foreground z-20' : 'max-w-3xl border-y'
      }`}
    >
      {chapter && exit ? (
        <div className="flex min-w-11 justify-center lg:me-3 [&_a]:min-h-11 [&_a]:min-w-11 [&_a]:justify-center">
          {exit}
        </div>
      ) : null}
      {readingPosition}
    </div>
  ) : null;
  const header = (
    <header
      className={`mx-auto grid w-full min-w-0 max-w-3xl grid-cols-1 gap-1 wrap-anywhere ${chapter ? 'justify-items-center text-center' : ''}`}
    >
      {identity || contents ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
          {identity}
          {contents}
        </div>
      ) : null}
      <div className="grid min-w-0 grid-cols-1 gap-1 py-1 sm:py-3">
        {titleLabel}
        <h1
          ref={headingRef}
          id={headingId}
          aria-describedby={titleNoteId}
          tabIndex={-1}
          className={`${chapter ? 'mx-auto text-[1.85rem] sm:text-[2.625rem]' : 'text-[1.625rem] sm:text-4xl'} min-w-0 max-w-[34ch] scroll-mt-[var(--shell-header-height,0px)] rounded-sm font-work-title text-balance font-semibold leading-tight tracking-tight wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring`}
        >
          {title}
        </h1>
        {titleNote ? (
          <div
            className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-sm leading-relaxed ${chapter ? 'justify-center' : ''}`}
          >
            <p id={titleNoteId} className={chapter ? 'w-full text-muted-foreground' : 'text-muted-foreground'}>
              {titleNote}
            </p>
            {titleNoteAction}
          </div>
        ) : null}
      </div>
    </header>
  );
  return (
    <section
      {...(chapter && gestures)}
      data-mode={chapter ? layout?.mode : undefined}
      data-columns={chapter ? layout?.columns : undefined}
      data-margins={chapter ? layout?.margins : undefined}
      data-theme={chapter ? layout?.theme : undefined}
      data-ink={chapter ? layout?.ink : undefined}
      data-weight={chapter ? layout?.weight : undefined}
      data-progress={chapter ? layout?.progress : undefined}
      ref={rootRef}
      onClickCapture={chapter ? dismissOtherReadingPanel : undefined}
      onFocusCapture={chapter ? dismissOtherReadingPanel : undefined}
      aria-labelledby={headingId}
      aria-busy={busy}
      className={`mx-auto w-full min-w-0 ${chapter ? 'relative min-h-dvh bg-background text-foreground [--bottom-nav-height:0px] [--shell-header-height:0px]' : 'max-w-[68rem] sm:px-5 gap-2 sm:gap-3 grid grid-cols-1 pt-3 pb-[max(2rem,env(safe-area-inset-bottom))] sm:pt-5'}`}
      lang={locale}
      data-slot="hosted-book-reader"
      data-mobile-tools={chapter && mobileToolsHidden ? 'hidden' : 'visible'}
    >
      {chapter && position}
      {chapter && renderChapter ? renderChapter(header) : header}
      {controls}
      {!chapter && position}
      <div
        className={`min-w-0 gap-4 sm:gap-6 ${chapter ? 'flex flex-1 flex-col' : 'grid grid-cols-1'}`}
        data-slot="reading-content"
      >
        {children}
      </div>
    </section>
  );
}
