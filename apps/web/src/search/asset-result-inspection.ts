import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { visibleStatement } from '@rezics/distribution/catalogue';
import { canonicalQuantityDecimal } from '@rezics/filter';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { sheetUnits } from '../features/catalogue/asset-grid';
import { publicPublicationStatements } from '../features/pages/subject-metadata';
import { kernelClient } from '../kernel/client';
import { locales } from '../paraglide/runtime.js';
import type { Subject } from '../subject/read-contract';
import { quantityPresentation } from '../subject/quantity-presentation';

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

type Measurement = { text: string; exact?: string };

function selected(subject: Subject, property: string, datatype: 'string' | 'quantity') {
  if (subject.resolution?.[property] === 'unresolved') return;
  const rows = publicPublicationStatements(subject, property);
  // Publication selects the public rank. Check that same native statement against its release.
  const row = rows.length === 1 ? subject.statements[property]?.find((statement) => statement === rows[0]) : undefined;
  if (
    !row ||
    row.property.id !== property ||
    row.property.data_type !== datatype ||
    row.rezics?.release !== subject.release ||
    row.value.type !== 'value' ||
    !visibleStatement(row) ||
    row.qualifiers.some((part) => part.property.id !== 'rezics:spoilerLevel')
  )
    return;
  return row.value.content;
}

function measurement(subject: Subject, property: string, unit: string, locale: string): Measurement | undefined {
  const value = selected(subject, property, 'quantity');
  if (!value || typeof value !== 'object' || !('unit' in value) || value.unit !== unit || !('amount' in value)) return;
  const presentation = quantityPresentation(value, {}, locale);
  if (!presentation) return;
  const amount = canonicalQuantityDecimal(value.amount);
  if (!amount || !/^\d+$/.test(amount) || (amount === '0' && property !== 'rezics:triangleCount')) return;
  if ('lowerBound' in value || 'upperBound' in value) return { text: presentation.numbers.replace(/^\+/, '') };
  return { text: new Intl.NumberFormat(locale).format(BigInt(amount)), exact: amount };
}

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
      selected(subject, 'rezics:assetKind', 'string') !== kind ||
      (version !== null && selected(subject, 'rezics:versionLabel', 'string') !== version) ||
      (format !== null && selected(subject, 'schema:encodingFormat', 'string') !== format)
    )
      return { status: 'changed' as const };
    const revision = subject.revision;
    if (kind === 'model')
      return {
        status: 'model' as const,
        revision,
        triangles: measurement(subject, 'rezics:triangleCount', '1', locale),
      };
    const sheet = (property: keyof typeof sheetUnits) => measurement(subject, property, sheetUnits[property], locale);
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
