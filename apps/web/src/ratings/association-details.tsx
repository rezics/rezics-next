import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { IdentifierDetail } from '../resource-identifier';

/** The disclosed assertion, independent of the current ballot or its revision. */
export function AssociationDetails({
  association,
  locale,
}: {
  association: { associationId: string; property: string; revision?: number; release?: string };
  locale: string;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  return (
    <>
      <IdentifierDetail
        label={m.subject_classification_association({}, options)}
        value={association.associationId}
        locale={locale}
      />
      <IdentifierDetail
        label={m.identifiers_inspect_property({}, options)}
        value={association.property}
        locale={locale}
      />
      {association.release && (
        <IdentifierDetail
          label={m.subject_classification_data_release({}, options)}
          value={association.release}
          locale={locale}
        />
      )}
      {association.revision !== undefined && (
        <div>
          <dt className="text-muted-foreground">{m.subject_classification_association_revision({}, options)}</dt>
          <dd>{new Intl.NumberFormat(locale, { useGrouping: false }).format(association.revision)}</dd>
        </div>
      )}
    </>
  );
}
