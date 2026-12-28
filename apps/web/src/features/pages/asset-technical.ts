import { quantityDecimalFromInput } from '@rezics/filter';
import type { SearchLoaderDeps } from '../../search/search-params';
import { quantityPresentation } from '../../subject/quantity-presentation';
import { defaultReader, type Reader } from '../../subject/reader';
import { assetSpecificationProperties } from '../catalogue/asset-specifications';
import { fieldLabel, isRecord, pageText, type Subject } from './shared';
import { publicPublicationStatements, type PublicationDefinitions } from './subject-metadata';

type Measurement = {
  statement: string;
  text: string;
  amount?: string;
  unit?: string;
  unitText?: string;
  bounded?: boolean;
};

export type TechnicalField = {
  property: string;
  iri: string;
  label: ReturnType<typeof pageText>;
  faceted: boolean;
  rows: Measurement[];
};

/** Keep exact reported magnitudes and units. Simulations can consume only a single, unambiguous amount. */
export function assetTechnicalFields(
  subject: Subject,
  definitions: PublicationDefinitions,
  locale: string,
  reader: Reader = defaultReader,
) {
  const type = definitions.types[subject.type];
  if (!type || !['rezics:CreativeAsset', 'rezics:AssetVersion'].includes(subject.type)) return [];
  return assetSpecificationProperties().flatMap((property): TechnicalField[] => {
    const slot = definitions.properties[property];
    if (!slot || !type.properties.includes(property) || !subject.statements[property]?.length) return [];
    const label = fieldLabel(pageText(slot.labels, locale), locale);
    if (!label.text) return [];
    const rows = publicPublicationStatements(subject, property, reader, locale).flatMap((statement): Measurement[] => {
      if (
        statement.property.id !== property ||
        statement.property.data_type !== slot.datatype ||
        statement.value.type !== 'value'
      )
        return [];
      const content = statement.value.content;
      if (slot.datatype === 'string' && typeof content === 'string' && content.trim())
        return [{ statement: statement.id, text: content }];
      if (
        slot.datatype !== 'quantity' ||
        !isRecord(content) ||
        typeof content.unit !== 'string' ||
        !slot.units?.includes(content.unit) ||
        typeof content.amount !== 'string'
      )
        return [];
      const value = quantityPresentation(content, {}, locale);
      if (!value || value.unitLabel === null) return [];
      const text = [value.numbers.replace(/^\+/, ''), value.unitLabel].filter(Boolean).join(' ');
      return [
        {
          statement: statement.id,
          text,
          amount: content.amount,
          unit: content.unit,
          unitText: value.unitLabel,
          bounded: 'lowerBound' in content || 'upperBound' in content,
        },
      ];
    });
    return rows.length ? [{ property, iri: slot.iri, label, faceted: type.facets.includes(property), rows }] : [];
  });
}

const settingsUnits = {
  frameRate: 'https://rezics.com/vocab/framesPerSecond',
  spriteColumns: '1',
  spriteRows: '1',
  maxParticles: '1',
  particleLifetime: 'http://www.wikidata.org/entity/Q11574',
  emissionRate: 'https://rezics.com/vocab/particlesPerSecond',
} as const;

export function previewSettings(fields: TechnicalField[]) {
  const settings: Partial<Record<keyof typeof settingsUnits, number>> = {};
  for (const key of Object.keys(settingsUnits) as (keyof typeof settingsUnits)[]) {
    const rows = fields.find((field) => field.property === 'rezics:' + key)?.rows;
    const row = rows?.length === 1 ? rows[0] : undefined;
    if (!row?.amount || row.bounded || row.unit !== settingsUnits[key]) continue;
    const value = Number(row.amount);
    if (Number.isFinite(value) && value >= 0 && (row.unit !== '1' || Number.isSafeInteger(value)))
      settings[key] = value;
  }
  return settings;
}

export function measurementFilter(
  property: string,
  row: Measurement,
): Pick<SearchLoaderDeps, 'facets' | 'ranges'> | undefined {
  if (!row.amount || !row.unit) {
    // An authored label may exceed the native code filter's UTF-16 or encoded byte limit.
    if (row.text.length > 128 || new TextEncoder().encode(row.text).byteLength > 256) return;
    return { facets: { [property]: [row.text] } };
  }
  const amount = quantityDecimalFromInput(row.amount);
  if (row.bounded || amount === undefined) return;
  return {
    facets: {},
    ranges: { [property]: { type: 'quantity' as const, unit: row.unit, gte: amount, lte: amount } },
  };
}
