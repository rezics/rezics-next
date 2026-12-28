import { control } from '../visit';
import { Button } from '@rezics/ui/shadcn/button';
import { getLocale } from '../../../paraglide/runtime.js';
import { useSession } from '../../../session/query';
import { formatFicPoint } from '../point';
import { communityCopy } from './copy';
import { useEntry } from './entry';
import { Wording } from './wording';

type Selection = { postId: string; revisionId: string };

/** A report identifies an exact revision. Do not substitute a corrected head for the reported wording. */
export function FicReview(props: Selection) {
  const session = useSession();
  if (session.state !== 'signed-in') return null;
  return (
    <Inspect
      key={JSON.stringify([session.subject, props.postId, props.revisionId])}
      {...props}
      viewer={session.subject}
    />
  );
}

function Inspect({ viewer, postId, revisionId }: Selection & { viewer: string }) {
  const locale = getLocale();
  const labels = communityCopy(locale);
  const session = useSession();
  const { entry, error, busy, read, clear } = useEntry(
    {
      viewer,
      postId,
      isCurrent: () => session.state === 'signed-in' && session.subject === viewer,
    },
    false,
    undefined,
    false,
  );
  const { words, waiting, remarkAfter, remark } = entry?.post ?? {};
  return (
    <section className="min-w-0 space-y-3" aria-busy={busy}>
      {error && <p role="alert">{labels.unavailable}</p>}
      {entry && words ? (
        <>
          {(entry.author || entry.recipient) && (
            <p className="text-sm font-medium wrap-anywhere">
              <bdi>{entry.author}</bdi>
              {entry.recipient && (
                <>
                  {' '}
                  → <bdi>{entry.recipient}</bdi>
                </>
              )}
            </p>
          )}
          {waiting && (
            <p className="text-sm">
              {labels.boundary} · <bdi>{formatFicPoint(waiting, locale)}</bdi>
            </p>
          )}
          <Wording words={words} labels={labels} subjects={entry.subjects} />
          {remarkAfter && (
            <div className="space-y-1 border-s-2 ps-3">
              <p className="font-medium">
                {labels.after} {remarkAfter.toLocaleString(locale)}
              </p>
              {remark ? (
                <p dir="auto" className="whitespace-pre-wrap">
                  {remark.text}
                </p>
              ) : (
                <Button
                  type="button"
                  className={control}
                  variant="outline"
                  disabled={busy}
                  onClick={() => void read({ view: 'remark', revisionId })}
                >
                  {labels.reveal}
                </Button>
              )}
            </div>
          )}
          <Button type="button" className={control} variant="ghost" onClick={clear}>
            {labels.hide}
          </Button>
        </>
      ) : (
        <Button
          type="button"
          className={control}
          variant="outline"
          disabled={busy}
          onClick={() => void read({ view: 'details', revisionId })}
        >
          {error ? labels.retry : labels.reveal} · Fic
        </Button>
      )}
    </section>
  );
}
