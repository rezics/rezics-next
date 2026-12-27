import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { sheetUnits } from '../features/catalogue/asset-grid';
import { inspectionMeasurement, inspectionValue } from '../features/pages/asset-inspection';
import { kernelClient } from '../kernel/client';
import { locales } from '../paraglide/runtime.js';

const address = v.strictObject({
  id: v.pipe(v.string(), v.uuid()),
  type: v.picklist(['rezics:CreativeAsset', 'rezics:AssetVersion']),
  kind: v.picklist(['model', 'sprite']),
  version: v.nullable(v.pipe(v.string(), v.maxLength(1500))),
  format: v.nullable(v.pipe(v.string(), v.maxLength(1500))),
  release: v.pipe(v.string(), v.regex(/^sha256:[0-9a-f]{64}$/)),
  locale: v.picklist(locales),
});
export type AssetInspectionAddress = v.InferOutput<typeof address>;

/** A fresh, anonymous Global read of the selected holder. Never join other rows or follow redirects. */
export const inspectAssetResult = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(address, input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const { id, type, locale, kind, version, format, release } = data;
    const response = await kernelClient(locale)
      .subjects({ id })
      .get({
        query: { language: locale, includeViewerActions: false },
        fetch: { signal: getRequest().signal, cache: 'no-store', credentials: 'omit', redirect: 'manual' },
      });
    if (response.status !== 200 || response.error || !response.data) return null;
    const { subject } = response.data;
    if (
      subject.id !== id ||
      subject.type !== type ||
      subject.context !== PAGE_GLOBAL_CONTEXT ||
      subject.release !== release ||
      !Number.isSafeInteger(subject.revision) ||
      subject.revision < 0 ||
      inspectionValue(subject, 'rezics:assetKind', 'string') !== kind ||
      (version !== null && inspectionValue(subject, 'rezics:versionLabel', 'string') !== version) ||
      (format !== null && inspectionValue(subject, 'schema:encodingFormat', 'string') !== format)
    )
      return { status: 'changed' as const };
    const revision = subject.revision;
    if (kind === 'model')
      return {
        status: 'model' as const,
        revision,
        triangles: inspectionMeasurement(subject, 'rezics:triangleCount', '1', locale),
      };
    const sheet = (property: keyof typeof sheetUnits) =>
      inspectionMeasurement(subject, property, sheetUnits[property], locale);
    return {
      status: 'sprite' as const,
      revision,
      width: sheet('rezics:pixelWidth'),
      height: sheet('rezics:pixelHeight'),
      columns: sheet('rezics:spriteColumns'),
      rows: sheet('rezics:spriteRows'),
    };
  });

export type AssetInspection = Awaited<ReturnType<typeof inspectAssetResult>>;
