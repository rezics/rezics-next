import { QueryClientContext } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useContext } from 'react';
import { Exposure } from '../../../kernel/exposure';
import { m } from '../../../paraglide/messages.js';
import { useSession } from '../../../session/query';
import { spoilerLevel, type Stmt } from '../../pages/shared';
import { OverviewContext } from '../../pages/overview-context';

/** Library alone reads the private inventory and authorizes an addition. */
export function EditionCopies({
  edition,
  title,
  numbers,
}: {
  edition: string;
  title: string;
  numbers?: Stmt[] | undefined;
}) {
  const overview = useContext(OverviewContext);
  const client = useContext(QueryClientContext);
  const number = numbers?.length === 1 ? numbers[0] : undefined;
  const code =
    overview &&
    number &&
    spoilerLevel(number) <= overview.reader.spoilerLevel &&
    number.value.type === 'value' &&
    typeof number.value.content === 'string'
      ? number.value.content
      : '';
  return overview && client ? (
    <PrivateCopies
      code={code}
      edition={edition}
      title={title}
      reader={overview.cacheReader ?? null}
      locale={overview.locale}
    />
  ) : null;
}

function PrivateCopies({
  edition,
  title,
  reader,
  code,
  locale,
}: {
  edition: string;
  title: string;
  reader: string | null;
  code: string;
  locale: string;
}) {
  const session = useSession();
  if (session.state !== 'signed-in' || !session.subject || (reader && session.subject !== reader)) return null;
  return (
    <Exposure operation="copy.list">
      <Link
        to="/library/copies"
        search={{ subjectId: edition }}
        preload={false}
        className="ui-touch-target inline-flex items-center text-sm font-medium text-destination hover:underline"
        aria-description={title}
      >
        <span>
          {m.music_pressing_copies({}, { locale: locale as never })}
          {code && (
            <>
              {' '}
              · <bdi>{code}</bdi>
            </>
          )}
        </span>
      </Link>
    </Exposure>
  );
}
