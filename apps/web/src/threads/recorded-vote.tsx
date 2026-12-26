import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

/** Exact rating evidence belongs to the already opened source details. */
export function RecordedVote({
  units,
  questionId,
  revision,
  locale = getLocale(),
  peers,
}: {
  units: string;
  questionId: string;
  revision: string;
  locale?: string;
  peers?: readonly string[];
}) {
  const options = { locale: locale as ReturnType<typeof getLocale> };
  const question = m.post_history_question({}, options);
  return (
    <>
      <span>{m.thread_provenance_vote({ units, revision }, options)}</span>
      {' · '}
      {question} <ResourceIdentifier value={questionId} label={question} locale={locale} peers={peers} />
    </>
  );
}
