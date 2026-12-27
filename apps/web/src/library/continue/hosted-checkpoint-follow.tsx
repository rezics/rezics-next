import { useOperation } from '../../kernel/exposure';
import { ShellPathLink } from '../../shell/path-link';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { FollowTargetControl } from '../follow-target-control';
import type { CheckpointUpdate } from './hosted-checkpoint-update';

type Target = NonNullable<Extract<CheckpointUpdate, { state: 'ready' }>['follow']>;

/** The feed follows the Subject. Its latest publication may differ from the saved one. */
export function ChapterFollow({
  subjectId,
  target,
  locale,
  reference,
}: {
  subjectId: string;
  target: Target;
  locale: Locale;
  reference: string | undefined;
}) {
  const read = useOperation('follow.get');
  const create = useOperation('follow.put');
  const remove = useOperation('follow.delete');
  const list = useOperation('follow.list');
  const options = { locale };
  if (!read || (!create && !remove)) return null;
  const clue = reference ?? target.edition;
  const name = clue ? target.title + ' · ' + clue : target.title;
  const scope =
    target.kind === 'edition'
      ? m.library_serial_edition({}, options)
      : target.kind === 'series'
        ? m.library_serial_series({}, options)
        : m.library_serial_book({}, options);
  return (
    <div className="grid w-full min-w-0 gap-1 border-t pt-2">
      <p>
        <bdi className="font-medium" lang={target.language}>
          {target.title}
        </bdi>
        {clue && (
          <>
            {' '}
            · <bdi>{clue}</bdi>
          </>
        )}{' '}
        · {scope}
      </p>
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        <FollowTargetControl targetId={subjectId} panelTarget={name} chooseAudience />
        {list && (
          <ShellPathLink
            path="/feeds/books"
            href={`/${locale}/feeds/books`}
            className="ui-control-sm inline-flex items-center rounded-sm text-destination underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {m.feeds_book_updates({}, options)}
          </ShellPathLink>
        )}
      </div>
    </div>
  );
}
