import type { AnalysisSection, CountObservation } from './observations';

type Messages = {
  empty: string;
  unavailable: string;
  preparing: string;
  observed: (value: string) => string;
  lowerBound: (value: string) => string;
  estimate: (value: string) => string;
};

function formatCount(observation: CountObservation, format: Intl.NumberFormat, messages: Messages): string {
  switch (observation.kind) {
    case 'unavailable':
    case 'preparing':
      return messages[observation.kind];
    case 'exact':
      return format.format(observation.value);
    case 'observed':
      return messages.observed(format.format(observation.value));
    case 'lower-bound':
      return messages.lowerBound(format.format(observation.value));
    case 'estimate':
      return messages.estimate(format.format(observation.value));
  }
}

/** Render admitted sections verbatim. A concealed source must not produce a section at all. */
export function EntityAnalysisView({
  title,
  locale,
  sections,
  messages,
}: {
  title: string;
  locale: string;
  sections: readonly AnalysisSection[];
  messages: Messages;
}) {
  const format = new Intl.NumberFormat(locale);
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {sections.length === 0 ? <p className="text-sm text-muted-foreground">{messages.empty}</p> : null}
      {sections.map((section) => (
        <section
          key={section.id}
          aria-label={section.source}
          className="min-w-0 rounded-lg border border-border bg-card p-4 text-card-foreground"
        >
          <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{section.source}</h2>
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{section.cohort}</p>
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            {section.metrics.map(({ id, label, observation }) => (
              <div key={id} className="min-w-0 border-t border-border pt-3 [overflow-wrap:anywhere]">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1 font-medium tabular-nums">{formatCount(observation, format, messages)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
