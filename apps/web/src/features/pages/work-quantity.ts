import { quantityPresentation } from '../../subject/quantity-presentation';
import { isRecord, type Stmt } from './shared';

/** Keep bounded and fractional quantities in the full native reader. */
export function wholeWorkQuantity(statement: Stmt, locale: string) {
  if (statement.property.data_type !== 'quantity' || statement.value.type !== 'value') return;
  const content = statement.value.content;
  if (!isRecord(content)) return;
  const quantity = quantityPresentation(content, {}, locale);
  if (!quantity || !/^\+\d+$/u.test(quantity.numbers)) return;
  const amount = Number(quantity.numbers);
  if (Number.isSafeInteger(amount)) return { amount, unit: content.unit };
}

export function workQuantity(statement: Stmt, locale: string) {
  const quantity = wholeWorkQuantity(statement, locale);
  if (!quantity) return;
  const { amount, unit } = quantity;
  if (unit === '1' && ['schema:numberOfEpisodes', 'schema:numberOfPages'].includes(statement.property.id))
    return new Intl.NumberFormat(locale).format(amount);
  if (statement.property.id !== 'schema:duration') return;
  const seconds =
    unit === 'http://www.wikidata.org/entity/Q11574'
      ? amount
      : unit === 'http://www.wikidata.org/entity/Q7727'
        ? amount * 60
        : undefined;
  if (!seconds || !Number.isSafeInteger(seconds)) return;
  const units = [
    ['hour', Math.floor(seconds / 3600)],
    ['minute', Math.floor((seconds % 3600) / 60)],
    ['second', seconds % 60],
  ] as const;
  return units
    .filter(([, value]) => value > 0)
    .map(([unit, value]) => new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' }).format(value))
    .join(' ');
}
