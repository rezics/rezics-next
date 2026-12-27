import { X } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import { MemoCaptureTimes, memoDate } from './memo-list';
import type { MemoSelection } from './memo-export';

export function ChosenMemos({
  chosen,
  locale,
  remove,
}: {
  chosen: MemoSelection[];
  locale: string;
  remove?: ((id: string) => void) | undefined;
}) {
  const peers = identityPeers(
    chosen,
    (item) => item.memoId,
    (item) => [item.excerpt, memoDate(item.savedAt, locale)],
  );
  return (
    <ol className="min-w-0 divide-y divide-border">
      {chosen.map((item, index) => {
        const matches = peers.get(item.memoId);
        return (
          <li key={item.memoId} className="flex items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <span className="text-muted-foreground">{index + 1}. </span>
              <bdi>{item.excerpt || m.knowledge_memo_body()}</bdi>{' '}
              {matches && <span className="font-mono text-xs">{shortenIdentifier(item.memoId, matches)}</span>}
              <p className="mt-1 text-xs text-muted-foreground">
                {item.originalCapturedAt ? (
                  <MemoCaptureTimes memo={item} locale={locale} />
                ) : (
                  <>
                    <time dateTime={item.createdAt}>
                      {m.notes_export_created({ date: memoDate(item.createdAt, locale) })}
                    </time>
                    {' · '}
                  </>
                )}
                <time dateTime={item.savedAt}>{m.notes_export_saved({ date: memoDate(item.savedAt, locale) })}</time>
              </p>
            </div>
            {remove && (
              <Button
                type="button"
                size="icon"
                className="ui-touch-target"
                variant="ghost"
                aria-label={m.notes_export_remove({ index: index + 1 })}
                onClick={() => remove(item.memoId)}
              >
                <X aria-hidden />
              </Button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
