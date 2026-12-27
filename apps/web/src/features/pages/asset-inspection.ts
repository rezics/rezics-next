import { visibleStatement } from '@rezics/distribution/catalogue';
import { canonicalQuantityDecimal } from '@rezics/filter';
import { quantityPresentation } from '../../subject/quantity-presentation';
import type { Subject } from '../../subject/read-contract';
import type { PreviewReference } from '../asset-tools/catalogue';
import { assetMeasurementUnit } from '../catalogue/asset-specifications';
import type { AssetField } from './asset-publication';
import type { TechnicalField } from './asset-technical';
import { publicPublicationStatements, type PublicationDefinitions } from './subject-metadata';

type Measurement = { text: string; exact?: string };

export function inspectionValue(subject: Subject, property: string, datatype: 'string' | 'quantity') {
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

export function inspectionMeasurement(
  subject: Subject,
  property: string,
  unit: string,
  locale: string,
): Measurement | undefined {
  const value = inspectionValue(subject, property, 'quantity');
  if (!value || typeof value !== 'object' || !('unit' in value) || value.unit !== unit || !('amount' in value)) return;
  const presentation = quantityPresentation(value, {}, locale);
  if (!presentation) return;
  const amount = canonicalQuantityDecimal(value.amount);
  if (!amount || !/^\d+$/.test(amount) || (amount === '0' && property !== 'rezics:triangleCount')) return;
  if ('lowerBound' in value || 'upperBound' in value) return { text: presentation.numbers.replace(/^\+/, '') };
  return { text: new Intl.NumberFormat(locale).format(BigInt(amount)), exact: amount };
}

/** Only carry facts already shown on this version and eligible for individual inspection. */
export function modelReference({
  subject,
  definitions,
  fields,
  technical,
  locale,
}: {
  subject: Subject;
  definitions: PublicationDefinitions;
  fields: AssetField[];
  technical: TechnicalField[];
  locale: string;
}): PreviewReference | undefined {
  if (subject.type !== 'rezics:AssetVersion') return;
  const property = 'rezics:triangleCount';
  const count = technical.find((field) => field.property === property);
  const version = fields.find((field) => field.property === 'rezics:versionLabel');
  if (
    !version?.label.text ||
    !fields.some((field) => field.property === 'rezics:assetKind') ||
    inspectionValue(subject, 'rezics:assetKind', 'string') !== 'model' ||
    !count ||
    count.rows.length !== 1 ||
    !/^\+\d+$/.test(count.rows[0]?.amount ?? '') ||
    assetMeasurementUnit(property, definitions.properties[property]) !== '1'
  )
    return;
  const label = inspectionValue(subject, version.property, 'string');
  const triangles = inspectionMeasurement(subject, property, '1', locale);
  if (typeof label !== 'string' || label !== version.rows[0]?.content || !triangles?.exact) return;
  return { tool: 'model', versionLabel: version.label, version: label, triangles: triangles.text };
}
