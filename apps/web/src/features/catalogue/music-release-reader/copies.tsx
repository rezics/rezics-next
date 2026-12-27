import { Link } from '@tanstack/react-router';
import { useContext } from 'react';
import { Exposure } from '../../../kernel/exposure';
import { m } from '../../../paraglide/messages.js';
import { useSession } from '../../../session/query';
import { OverviewContext } from '../../pages/overview-context';

/** Library alone reads the private inventory and authorizes an addition. */
export function EditionCopies({ edition, title }: { edition: string; title: string }) {
  const overview = useContext(OverviewContext);
  return overview?.cacheReader ? (
    <PrivateCopies edition={edition} title={title} reader={overview.cacheReader} locale={overview.locale} />
  ) : null;
}

function PrivateCopies({
  edition,
  title,
  reader,
  locale,
}: {
  edition: string;
  title: string;
  reader: string;
  locale: string;
}) {
  const session = useSession();
  if (session.state !== 'signed-in' || session.subject !== reader) return null;
  return (
    <Exposure operation="copy.list">
      <Link
        to="/library/copies"
        search={{ subjectId: edition }}
        preload={false}
        className="ui-touch-target inline-flex items-center text-sm font-medium text-destination hover:underline"
        aria-description={title}
      >
        {m.music_pressing_copies({}, { locale: locale as never })}
      </Link>
    </Exposure>
  );
}
