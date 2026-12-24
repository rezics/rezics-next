import { ResourceIdentifier } from '../../../resource-identifier';
import { m } from '../../../paraglide/messages.js';
import { isLocale } from '../../../paraglide/runtime.js';
import { reviewedHead, isExtensionComparison, isReleaseComparison, type PublicationPreview } from './model';

export function ImportReview({
  preview,
  locale,
  filename,
}: {
  preview: PublicationPreview;
  locale: string;
  filename: string;
}) {
  const o = { locale: isLocale(locale) ? locale : 'en' };
  const { identity, comparison } = preview;
  const current = reviewedHead(preview);
  if (!identity) return null;
  const groups: [string, string[]][] = isReleaseComparison(comparison)
    ? [
        [m.definition_publication_added_types({}, o), comparison.addedTypes],
        [m.definition_publication_changed_types({}, o), comparison.changedTypes],
        [m.definition_publication_removed_types({}, o), comparison.removedTypes],
        [m.rw_authoring_added_fields({}, o), comparison.addedProperties],
        [m.rw_authoring_changed_fields({}, o), comparison.changedProperties],
        [m.rw_authoring_removed_fields({}, o), comparison.removedProperties],
      ]
    : isExtensionComparison(comparison)
      ? [
          [m.definition_publication_added_terms({}, o), comparison.addedTerms],
          [m.rw_authoring_changed_terms({}, o), comparison.changedTerms],
          [m.definition_publication_removed_terms({}, o), comparison.removedTerms],
        ]
      : [];
  return (
    <div className="min-w-0 space-y-4">
      <section className="grid gap-3 border-y border-border py-3 sm:grid-cols-2">
        <div className="min-w-0">
          <h2 className="text-sm text-muted-foreground">{m.definition_publication_identity({}, o)}</h2>
          <p className="font-semibold">
            <bdi>{filename}</bdi>
            {identity.version && (
              <>
                {' '}
                · {m.definition_publication_version({}, o)} <bdi>{identity.version}</bdi>
              </>
            )}
          </p>
          <ResourceIdentifier value={identity.digest} peers={current ? [current.digest] : []} locale={locale} />
        </div>
        {current && (
          <div className="min-w-0 sm:border-s sm:border-border sm:ps-5">
            <h2 className="text-sm text-muted-foreground">{m.definition_publication_current_head({}, o)}</h2>
            <p className="font-semibold tabular-nums">{current.head}</p>
            <ResourceIdentifier value={current.digest} peers={[identity.digest]} locale={locale} />
          </div>
        )}
      </section>
      {comparison && (
        <section className="space-y-1">
          <h2 className="text-lg font-semibold">{m.definition_publication_comparison({}, o)}</h2>
          {groups.every(([, values]) => !values.length) ? (
            <p>{m.rw_authoring_no_changes({}, o)}</p>
          ) : (
            <dl className="divide-y divide-border">
              {groups.map(
                ([label, values]) =>
                  values.length > 0 && (
                    <div
                      key={label}
                      className="grid items-baseline gap-1 py-2 sm:grid-cols-[minmax(10rem,1fr)_minmax(0,2fr)]"
                    >
                      <dt className="flex items-baseline justify-between gap-2 text-sm font-medium sm:pe-5">
                        {label}
                        <span className="tabular-nums text-muted-foreground">{values.length}</span>
                      </dt>
                      <dd className="min-w-0">
                        <ul className="space-y-1 text-sm">
                          {values.map((value) => (
                            <li key={value}>
                              <code dir="ltr">{value}</code>
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </div>
                  ),
              )}
            </dl>
          )}
        </section>
      )}
    </div>
  );
}
