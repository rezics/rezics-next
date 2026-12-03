import type { ReactNode, Ref } from 'react';

type ReaderWorkspaceProps = {
  rootRef: Ref<HTMLElement>;
  headingId: string;
  headingRef: Ref<HTMLHeadingElement>;
  title: ReactNode;
  titleNote?: string | null;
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

/** A shared presentation frame for the Book identity, contents context and reading area. */
export function ReaderWorkspace({
  rootRef,
  headingId,
  headingRef,
  title,
  titleNote,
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
      className="mx-auto grid w-full min-w-0 max-w-[68rem] grid-cols-1 gap-3 pb-[max(2rem,env(safe-area-inset-bottom))] pt-3 sm:gap-5 sm:px-5 sm:pt-6"
      lang={locale}
      data-slot="hosted-book-reader"
      data-reading-mode={readingMode}
      data-mobile-tools={mobileToolsHidden ? 'hidden' : 'visible'}
    >
      <header className="grid min-w-0 grid-cols-1 gap-2 [overflow-wrap:anywhere]">
        {identity}
        {contents}
        <div className="grid min-w-0 grid-cols-1 gap-1">
          {titleLabel}
          <h1
            ref={headingRef}
            id={headingId}
            aria-describedby={titleNoteId}
            tabIndex={-1}
            className="min-w-0 max-w-[34ch] rounded-sm font-work-title text-2xl font-semibold leading-tight tracking-tight wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring sm:text-4xl"
          >
            {title}
          </h1>
          {titleNote ? (
            <p id={titleNoteId} className="text-sm leading-relaxed text-muted-foreground">
              {titleNote}
            </p>
          ) : null}
        </div>
      </header>
      {controls}
      {readingPosition ? (
        <div
          data-slot="reading-position"
          data-pinned={pinReadingPosition}
          className={`min-w-0 scroll-mt-[var(--shell-header-height,0px)] ${
            pinReadingPosition ? 'sticky top-[var(--shell-header-height,0px)] z-20 self-start' : ''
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
