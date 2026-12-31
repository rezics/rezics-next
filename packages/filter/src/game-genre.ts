import type { FilterDocument } from './filter.ts';

/** An authored selector names reviewed meaning. Only the native reader may resolve it to a live item. */
export const visualNovelGenre = 'https://rezics.com/schemes/game-genre/visual-novel';
export type GameGenreFilter = 'all' | 'releases' | 'before-2000';

function target(key: GameGenreFilter) {
  return key === 'all' ? 'schema:VideoGame' : 'wd:Q20631656';
}

export function gameGenreFilter(key: GameGenreFilter): FilterDocument {
  const property = key === 'all' ? 'schema:genre' : 'schema:exampleOfWork';
  const and: FilterDocument[] = [{ type: { in: [target(key)] } }, { statement: { property, in: [visualNovelGenre] } }];
  if (key === 'before-2000') and.push({ statement: { property: 'schema:datePublished', range: { lte: 1999 } } });
  return { and };
}

function oneType(filter: FilterDocument | undefined, type: string) {
  return filter && 'type' in filter && filter.type.in.length === 1 && filter.type.in[0] === type;
}

/** On a closed, parsed document only. Additional operands cannot be discarded by the specialized reader. */
export function readGameGenreFilter(filter: FilterDocument): GameGenreFilter | undefined {
  if ('saved' in filter) {
    switch (filter.saved) {
      case 'visual-novel/all':
        return 'all';
      case 'visual-novel/releases':
        return 'releases';
      case 'visual-novel/before-2000':
        return 'before-2000';
      default:
        return;
    }
  }
  if (!('and' in filter) || (filter.and.length !== 2 && filter.and.length !== 3)) return;
  const [type, operand, date] = filter.and;
  if (!operand) return;
  if ('saved' in operand) {
    const key = readGameGenreFilter(operand);
    return key && !date && oneType(type, target(key)) ? key : undefined;
  }
  if (!('statement' in operand)) return;
  const value = operand.statement;
  if (
    !('in' in value) ||
    value.in.length !== 1 ||
    value.in[0] !== visualNovelGenre ||
    value.inverse ||
    value.qualifiers ||
    value.concept
  )
    return;
  if (oneType(type, target('all')) && value.property === 'schema:genre' && !date) return 'all';
  if (!oneType(type, target('releases')) || value.property !== 'schema:exampleOfWork') return;
  if (!date) return 'releases';
  if (
    !('statement' in date) ||
    date.statement.property !== 'schema:datePublished' ||
    date.statement.qualifiers ||
    !('range' in date.statement)
  )
    return;
  const range = date.statement.range;
  if (range.type === undefined && range.unit === undefined && range.gte === undefined && range.lte === 1999)
    return 'before-2000';
}
