import { type SourceFigures } from '@rezics/definitions/source-statistic-observation';
export { SOURCE_OBSERVATION_MAX_BYTES, SourceFiguresSchema, type SourceFigures, } from '@rezics/definitions/source-statistic-observation';
export declare const SOURCE_STATISTICS_MAX_BODY_BYTES = 65536;
/** Shape validation runs before serialization, so arrays/keys and byte work are bounded.
 * Canonical ascending keys avoid two encodings of the same histogram. Neither a
 * missing bin nor a missing rank denominator is synthesized by the reader.
 */
export declare function validSourceFigures(source: string, figures: unknown, count: number): figures is SourceFigures;
