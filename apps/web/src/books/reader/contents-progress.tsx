import { m } from '../../paraglide/messages.js';
import { SearchProgress } from '../../search/search-window/progress';

/** One request for rows can cross several empty native windows. Never choose a row for the reader. */
export function ContentsProgress({
  locale,
  cursor,
  pending,
  read,
}: {
  locale: string;
  cursor: string;
  pending: boolean;
  read: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 py-2 text-sm text-muted-foreground">
      <SearchProgress
        locale={locale}
        receipt={cursor}
        suspended={pending}
        limit={32}
        read={read}
        progress={<p role="status">{m.subject_relation_loading({}, { locale: locale as never })}</p>}
      />
    </div>
  );
}
