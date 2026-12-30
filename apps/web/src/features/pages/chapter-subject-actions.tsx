import { isCollectionTarget } from '@rezics/operations/resource';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Bookmark, MessageCircle } from 'lucide-react';
import { useRef } from 'react';
import { useFavoritesReader } from '../../favorites/reader';
import { AddToCollection } from '../../favorites/save-dialog';
import { BookmarkIcon, useBookmark } from '../../favorites/toggle';
import { useOperationAdmission } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { AccountActionDialog } from '../../session/account-action-dialog';

type Chapter = { id: string; title: string; locale: Locale };

const action = 'ui-control-sm min-h-10 h-auto px-2 whitespace-normal wrap-anywhere';

/** A chapter can have several placements and texts. The saved resource is always its Subject. */
function ChapterFavorite({ id, title, locale, current }: Chapter & { current: () => boolean }) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const target = { family: 'subject', id } as const;
  const bookmark = useBookmark(target, current, { source: title, triggerRef });
  const collect = useOperationAdmission('collection_member.create', undefined, true) === 'available';
  return (
    <>
      {bookmark.available && (
        <Button
          ref={triggerRef}
          type="button"
          size="sm"
          variant="ghost"
          className={action}
          aria-pressed={bookmark.saved}
          aria-disabled={bookmark.disabled}
          onClick={bookmark.toggle}
        >
          <BookmarkIcon saved={bookmark.saved} />
          {bookmark.saved === undefined
            ? bookmark.label
            : bookmark.saved
              ? m.book_chapter_saved({}, { locale })
              : m.book_chapter_favorite({}, { locale })}
        </Button>
      )}
      {bookmark.confirmation}
      {collect && <AddToCollection target={target} source={title} current={current} />}
    </>
  );
}

export function ChapterSubjectActions({
  id,
  title,
  locale,
  returnTo,
  discussion,
}: Chapter & { returnTo: string | undefined; discussion: string | undefined }) {
  const { session, reader } = useFavoritesReader();
  const label = m.book_chapter_favorite({}, { locale });
  return (
    <div data-slot="chapter-actions" className="flex min-w-0 flex-wrap items-center gap-x-1 empty:hidden">
      {returnTo &&
        isCollectionTarget({ family: 'subject', id }) &&
        (reader ? (
          <ChapterFavorite
            key={JSON.stringify([id, reader.id])}
            id={id}
            title={title}
            locale={locale}
            current={reader.current}
          />
        ) : (
          session.state === 'signed-out' && (
            <AccountActionDialog
              action={{ label, target: title }}
              returnTo={returnTo}
              trigger={
                <Button type="button" size="sm" variant="ghost" className={action}>
                  <Bookmark aria-hidden />
                  {label}
                </Button>
              }
            />
          )
        ))}
      {discussion && (
        <a
          href={discussion}
          data-view="discussion"
          className={buttonVariants({ size: 'sm', variant: 'ghost', className: action })}
        >
          <MessageCircle aria-hidden />
          {m.subject_discussion({}, { locale })}
        </a>
      )}
    </div>
  );
}
