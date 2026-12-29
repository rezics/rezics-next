import { createFileRoute } from '@tanstack/react-router';
import * as v from 'valibot';
import { validPin } from '../features/catalogue/cite/passage';
import { citationTools } from '../features/catalogue/cite/query';
import { CiteWorkspace } from '../features/catalogue/cite/workspace';
import { preparePrivatePage } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { productHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { productName } from '../shell/product-navigation';
import { referenceId } from '../subject/pasted-reference';
import { AuthoringDepartureBoundary } from '../threads/authoring-departure';

const id = v.exactOptional(v.pipe(v.string(), v.regex(referenceId), v.toLowerCase()));
const instant = v.exactOptional(
  v.pipe(
    v.union([v.number(), v.pipe(v.string(), v.regex(/^(?:0|[1-9]\d{0,15})$/), v.toNumber())]),
    v.safeInteger(),
    v.minValue(0),
  ),
);
const address = v.pipe(
  v.strictObject({ source: id, sourceId: id, timelineId: id, packageRevisionId: id, startMs: instant, endMs: instant }),
  v.check(({ source, ...pin }) => !Object.keys(pin).length || validPin({ subjectId: source, ...pin })),
);
export const Route = createFileRoute('/cite')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  beforeLoad: () => {
    preparePrivatePage();
  },
  validateSearch: (input: unknown) => v.parse(address, input),
  head: ({ match }) => productHead('cite', pageHeadContext(match.pathname), { robots: 'noindex, nofollow' }),
  component: CiteRoute,
});

function CiteRoute() {
  const session = useSession();
  const locale = getLocale();
  const product = productName('cite', locale);
  const { source, ...pin } = Route.useSearch();
  const video = source && (pin.timelineId || pin.sourceId) ? { subjectId: source, ...pin } : undefined;
  if (session.state === 'unknown') return <p role="status">{m.candidate_loading()}</p>;
  if (session.state === 'unavailable' || (session.state === 'signed-in' && !session.subject))
    return (
      <button type="button" className="ui-touch-target underline" onClick={() => location.reload()}>
        {m.subject_summary_reload()}
      </button>
    );
  return (
    <AuthoringDepartureBoundary
      key={JSON.stringify([session.state, session.subject, locale, source, video])}
      navigationContext={({ pathname, search }) => JSON.stringify([pathname, search])}
      navigationMessages={{ title: m.cite_leave({ product }), unsaved: m.cite_loss(), pending: m.cite_loss() }}
    >
      <CiteWorkspace locale={locale} initial={source} initialVideo={video} {...citationTools(locale)} />
    </AuthoringDepartureBoundary>
  );
}
