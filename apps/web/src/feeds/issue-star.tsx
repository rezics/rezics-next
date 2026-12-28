import { Button } from '@rezics/ui/shadcn/button';
import { Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { useReaderCurrentOrigin } from '../session/reader';
import { AccountSync } from '../account-sync';
import { isPublicationScopeId } from '../threads/publication-scope';
import { getLocale } from '../paraglide/runtime.js';
import { issueMarkHints } from './issue-mark-hints';
import { withMarks } from './issue-marks';
import { issueStarAdapter, readStars, setIssueStar } from './issue-stars';
import { operations, Retry, useUpdateRead } from './update-read';

type Target = { accountId: string; threadId: string; title: string };

export function ArchiveStarSync({ onApplied }: { onApplied: () => void }) {
  const origin = useReaderCurrentOrigin('archive-stars', operations);
  const reader = origin.current(0, false) ? origin.subject : null;
  const adapter = useMemo(() => (isPublicationScopeId(reader) ? issueStarAdapter(reader) : null), [reader]);
  return adapter && <AccountSync key={adapter.owner} adapter={adapter} onApplied={onApplied} />;
}

export function ArchiveStar(props: Target & { revision: number }) {
  const { accountId, threadId } = props;
  const query = useUpdateRead(['star', accountId, threadId, props.revision], true, async ({ data, signal }) => {
    const [starred] = await withMarks((db) => readStars(db, data.subject, [{ accountId, threadId }], signal));
    return starred!;
  });
  if (query.isError) return <Retry message={m.feeds_queue_blocked()} retry={() => void query.refetch()} />;
  if (query.isFetching || query.data === undefined) return null;
  return <ArchiveButton {...props} initial={query.data} />;
}

function ArchiveButton({ accountId, threadId, title, initial }: Target & { initial: boolean }) {
  const [starred, setStarred] = useState(initial);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const origin = useReaderCurrentOrigin('issue-star', operations);

  async function change() {
    if (pending || !origin.subject || !origin.current(0)) return;
    setPending(true);
    const ok = await setIssueStar(origin.subject, accountId, threadId, !starred, () => origin.current(0));
    if (!origin.current(0)) return;
    setPending(false);
    setFailed(!ok);
    if (ok) {
      setStarred(!starred);
    }
  }
  return (
    <>
      <IssueStar starred={starred} pending={pending} title={title} change={change} />
      {failed && (
        <span role="alert" className="text-sm">
          {m.feeds_queue_save_error()}
        </span>
      )}
    </>
  );
}

export function IssueStar({
  starred,
  pending,
  title,
  change,
}: {
  starred: boolean;
  pending: boolean;
  title: string;
  change: () => void;
}) {
  const action = starred ? m.feeds_queue_unstar() : issueMarkHints[getLocale()].star;
  return (
    <Button
      variant="ghost"
      size="icon"
      className="ui-touch-target shrink-0"
      focusableWhenDisabled
      disabled={pending}
      aria-label={action + ' · ' + title}
      aria-pressed={starred}
      title={action}
      onClick={() => void change()}
    >
      <Star aria-hidden fill={starred ? 'currentColor' : 'none'} />
    </Button>
  );
}
