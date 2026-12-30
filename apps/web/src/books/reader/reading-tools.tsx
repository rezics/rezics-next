import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ArrowLeft, ChartNoAxesColumn, ChevronRight, Download, Ellipsis, Info, X, type LucideIcon } from 'lucide-react';
import type { ComponentProps, ReactNode, Ref } from 'react';
import { m } from '../../paraglide/messages.js';
import './reading-tools.css';

/** Each tool replaces the list while open. Its row becomes the return control, keeping keyboard focus. */
export function ReadingToolView({
  label,
  icon: Icon,
  hint,
  children,
  locale,
  ...props
}: ComponentProps<'details'> & {
  label: string;
  icon: LucideIcon;
  hint?: ReactNode;
  locale: string;
}) {
  return (
    <details {...props} data-reader-view="">
      <NativeDisclosureSummary className="reading-tool-row">
        <Icon aria-hidden className="tool-icon" />
        <ArrowLeft aria-hidden className="tool-back rtl:rotate-180" />
        <span className="tool-back sr-only">{m.library_menu_back({}, { locale: locale as never })}</span>
        <span className="min-w-0 flex-1">{label}</span>
        {hint}
        <ChevronRight aria-hidden className="tool-next rtl:rotate-180" />
      </NativeDisclosureSummary>
      <div className="min-w-0 px-2 py-3 text-sm">{children}</div>
    </details>
  );
}

type ReadingToolsProps = {
  groupName: string;
  locale: string;
  endingRef: Ref<HTMLDivElement> | undefined;
  destinations: ReactNode;
  find: ReactNode;
  language: ReactNode;
  progress: ReactNode;
  discussion: ReactNode;
  chapterActions: ReactNode;
  manuscript: ReactNode;
  offers: ReactNode;
  links?: ReactNode;
};

export function ReadingTools({
  groupName,
  locale,
  endingRef,
  destinations,
  find,
  language,
  progress,
  discussion,
  chapterActions,
  manuscript,
  offers,
  links,
}: ReadingToolsProps) {
  const options = { locale: locale as never };
  const title = m.book_reader_tools({}, options);
  return (
    <details
      data-slot="chapter-tools"
      name={groupName}
      className="group/tools min-w-0"
      onToggle={(event) => {
        const tools = event.currentTarget;
        if (event.target !== tools || tools.open) return;
        const panel = tools.querySelector<HTMLElement>('[data-reader-panel]');
        if (!panel) return;
        panel.style.removeProperty('--passage-space');
        panel.scrollTop = 0;
        for (const child of panel.querySelectorAll<HTMLDetailsElement>(
          ':scope > details[open], [data-slot="downloaded-chapters"][open]',
        ))
          child.open = false;
      }}
    >
      <NativeDisclosureSummary
        title={title}
        className="ui-control-sm flex min-h-11 min-w-11 items-center justify-center rounded-md group-open/tools:bg-muted"
      >
        <Ellipsis aria-hidden className="size-5 group-open/tools:hidden" />
        <X aria-hidden className="hidden size-5 group-open/tools:block" />
        <span className="sr-only">{title}</span>
      </NativeDisclosureSummary>
      <div
        data-reader-panel=""
        className="reading-tools end-0"
        onToggle={(event) => {
          const panel = event.currentTarget;
          const view = event.target;
          if (!(view instanceof HTMLElement) || view.parentElement !== panel || !view.hasAttribute('data-reader-view'))
            return;
          panel.style.removeProperty('--passage-space');
          // Return the selected row into view even on a short screen without scrolling the chapter.
          panel.scrollTop = view.hasAttribute('open')
            ? 0
            : Math.max(0, view.offsetTop + view.offsetHeight - panel.clientHeight + 6);
        }}
      >
        {destinations}
        {find}
        {language}
        {endingRef && <div data-reader-mark="" className="empty:hidden" />}
        {(progress || endingRef) && (
          <ReadingToolView
            data-slot="reading-progress-tools"
            icon={ChartNoAxesColumn}
            label={m.book_reader_library_progress({}, options)}
            locale={locale}
          >
            {endingRef && <div ref={endingRef} data-book-reader-tools className="grid gap-3 empty:hidden" />}
            <div className="empty:hidden">{progress}</div>
          </ReadingToolView>
        )}
        {offers && (
          <ReadingToolView
            data-slot="reading-downloads"
            icon={Download}
            label={m.book_reader_download_export({}, options)}
            locale={locale}
          >
            {offers}
          </ReadingToolView>
        )}
        {manuscript && (
          <ReadingToolView
            data-slot="reading-publication"
            icon={Info}
            label={m.knowledge_publication_details({}, options)}
            locale={locale}
          >
            {manuscript}
          </ReadingToolView>
        )}
        <div data-slot="reading-links">
          {links}
          {discussion}
        </div>
        <div data-slot="reading-actions">{chapterActions}</div>
      </div>
    </details>
  );
}
