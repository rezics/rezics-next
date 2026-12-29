import type { PropertyDefinition } from '@rezics/definitions';
import { valueSchema } from '@rezics/definitions/contract';
import { sheetUnits } from './asset-grid';

const measurements = new Map(
  Object.entries({
    ...sheetUnits,
    'rezics:triangleCount': '1',
    'schema:duration': 'http://www.wikidata.org/entity/Q11574',
  }),
);
function amountPattern(schema: object) {
  return (schema as { properties?: { amount?: { pattern?: string } } }).properties?.amount?.pattern;
}
const integer = amountPattern(valueSchema('quantity', { integer: true }));

/** Plain digits are safe only for these single, whole measurements in their released unit. */
export function assetMeasurementUnit(property: string, definition: PropertyDefinition | undefined) {
  const unit = measurements.get(property);
  if (
    !unit ||
    definition?.datatype !== 'quantity' ||
    definition.multivalued ||
    definition.relation ||
    definition.disclosure ||
    definition.minimum !== (property === 'rezics:triangleCount' || property === 'schema:duration' ? 0 : 1) ||
    definition.minimumExclusive ||
    definition.units?.length !== 1 ||
    definition.units[0] !== unit
  )
    return;
  if (integer && amountPattern(definition.value) === integer) return unit;
}
