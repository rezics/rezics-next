import { isCollectionTarget } from '@rezics/operations/resource';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Bookmark, MessageCircle } from 'lucide-react';
import { SubjectSaveButtons } from '../../favorites/entry';
import { useFavoritesReader } from '../../favorites/reader';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { AccountActionDialog } from '../../session/account-action-dialog';

type Chapter = { id: string; title: string; locale: Locale };

const action = 'ui-control-sm min-h-10 h-auto px-2 whitespace-normal wrap-anywhere';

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
          <SubjectSaveButtons
            key={JSON.stringify([id, reader.id])}
            id={id}
            source={title}
            className={action}
            saveLabel={label}
            savedLabel={m.book_chapter_saved({}, { locale })}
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
