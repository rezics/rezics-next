import { IndexedPageNavigation, PageButton } from '@rezics/ui/page-navigation';
import { useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { BOOK_OUTLINE_WINDOW_SIZE } from './outline-state';

/** Numbers address already revealed rows. An opaque continuation may append no rows at all. */
export function ContentsPagination({
  locale,
  title,
  start,
  length,
  footer = false,
  busy,
  showWindow,
  read,
  retry,
}: {
  locale: string;
  title: string;
  start: number;
  length: number;
  footer?: boolean;
  busy: boolean;
  showWindow: (start: number, keyboard: boolean) => void;
  read?: ((keyboard: boolean) => void) | undefined;
  retry?: boolean;
}) {
  const keyboard = useRef(false);
  const options = { locale: locale as never };
  const pages = Math.ceil(length / BOOK_OUTLINE_WINDOW_SIZE);
  const continuation = read && (
    <PageButton
      disabled={busy}
      data-branch-result
      direction={retry ? undefined : 'next'}
      onClick={(event) => read(event.detail === 0)}
    >
      {retry ? m.book_reader_retry({}, options) : m.book_reader_more({}, options)}
    </PageButton>
  );
  if (pages < 2) return continuation ? <div>{continuation}</div> : null;
  return (
    <div
      onKeyDownCapture={() => {
        keyboard.current = true;
      }}
      onClickCapture={(event) => {
        keyboard.current = event.detail === 0;
      }}
    >
      <IndexedPageNavigation
        locale={locale}
        labels={{
          navigation: footer ? [title, m.rwshelfspot_page_links({}, options)].join(' · ') : title,
          page: (page) => m.library_window_number({ page }, options),
        }}
        page={1 + Math.floor(start / BOOK_OUTLINE_WINDOW_SIZE)}
        pages={pages}
        disabled={busy}
        pageKeys
        onPageChange={(page) => showWindow((page - 1) * BOOK_OUTLINE_WINDOW_SIZE, keyboard.current)}
        continuation={continuation}
      />
    </div>
  );
}
