import type { KeyboardEvent, ReactNode, Ref } from 'react';

type ReaderWorkspaceProps = {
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
  readingPosition?: ReactNode;
  children: ReactNode;
  busy: boolean;
  locale: string;
  readingMode: 'pinned' | 'flow';
  pinReadingPosition: boolean;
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

/** Wide media can use the full canvas while the controls keep a single measure. */
export function ReaderWorkspace({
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
  readingPosition,
  children,
  busy,
  locale,
  readingMode,
  pinReadingPosition,
  mobileToolsHidden,
}: ReaderWorkspaceProps) {
  const titleNoteId = titleNote ? `${headingId}-note` : undefined;
  return (
    <section
      ref={rootRef}
      aria-labelledby={headingId}
      aria-busy={busy}
      className="mx-auto grid w-full min-w-0 max-w-[68rem] grid-cols-1 gap-2 pb-[max(2rem,env(safe-area-inset-bottom))] pt-3 sm:gap-3 sm:px-5 sm:pt-5"
      lang={locale}
      data-slot="hosted-book-reader"
      data-reading-mode={readingMode}
      data-mobile-tools={mobileToolsHidden ? 'hidden' : 'visible'}
    >
      <header className="mx-auto grid w-full min-w-0 max-w-3xl grid-cols-1 gap-1 wrap-anywhere">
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
            className="min-w-0 max-w-[34ch] scroll-mt-[var(--shell-header-height,0px)] rounded-sm font-work-title text-[1.625rem] text-balance font-semibold leading-tight tracking-tight wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring sm:text-4xl"
          >
            {title}
          </h1>
          {titleNote ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm leading-relaxed">
              <p id={titleNoteId} className="text-muted-foreground">
                {titleNote}
              </p>
              {titleNoteAction}
            </div>
          ) : null}
        </div>
      </header>
      {controls}
      {readingPosition ? (
        <div
          data-slot="reading-position"
          data-pinned={pinReadingPosition}
          onKeyDown={dismissReadingDisclosure}
          className={`mx-auto flex w-full min-w-0 max-w-3xl flex-wrap items-center sm:gap-x-1 border-y bg-background py-0.5 wrap-anywhere scroll-mt-[var(--shell-header-height,0px)] ${
            pinReadingPosition
              ? 'sticky top-[var(--shell-header-height,0px)] z-20 max-h-[42dvh] self-start overflow-y-auto overscroll-contain'
              : ''
          }`}
        >
          {readingPosition}
        </div>
      ) : null}
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-6" data-slot="reading-content">
        {children}
      </div>
    </section>
  );
}
