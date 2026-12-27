import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';

export function PointEvidence({
  coordinates,
  accuracyMeters,
  locale = getLocale(),
}: {
  coordinates: readonly [longitude: number, latitude: number];
  accuracyMeters: number | null;
  locale?: ReturnType<typeof getLocale>;
}) {
  return (
    <>
      <code dir="ltr" className="block tabular-nums">
        {coordinates.join(', ')}
      </code>
      <span className="block text-sm font-normal">
        {accuracyMeters === null
          ? m.rw_geography_accuracy_unknown({}, { locale })
          : m.geography_review_accuracy({ meters: String(accuracyMeters) }, { locale })}
      </span>
    </>
  );
}
