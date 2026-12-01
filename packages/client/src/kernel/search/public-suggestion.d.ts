import { type PublicFilterCoveragePage } from './public-filter-coverage-page.ts';
import type { PublicFilterConsumerCapture, PublicFilterConsumerContext, PublicFilterConsumerOperationsFactory, PublicFilterConsumerStatus, PublicFilterQueriedObservation, PublicSuggestionCaptureInput, PublicSuggestionQuery } from './public-filter-consumer-contract.ts';
export type { PublicSuggestionCaptureInput, PublicSuggestionQuery } from './public-filter-consumer-contract.ts';
export interface PublicSuggestionOperations {
    capture(request: PublicSuggestionCaptureInput, context: PublicFilterConsumerContext): Promise<PublicFilterConsumerCapture>;
    query(queried: PublicFilterQueriedObservation, context: PublicFilterConsumerContext): Promise<PublicSuggestionQuery>;
    /** Transfers the original capture and its work allowance to the scoped page. */
    withScopedPage<T>(capture: Extract<PublicFilterConsumerCapture, {
        status: 'captured';
    }>, context: PublicFilterConsumerContext, read: (coverage: PublicFilterCoveragePage) => Promise<T>): Promise<T>;
    readStatus(request: Readonly<{
        queried: PublicFilterQueriedObservation;
        execution?: string;
    }>, context: PublicFilterConsumerContext): Promise<PublicFilterConsumerStatus>;
    closeObservation(queried: PublicFilterQueriedObservation, context: PublicFilterConsumerContext): Promise<void>;
    close(context?: PublicFilterConsumerContext): Promise<void>;
}
/** Prefix uses the ordinary capture registry, native Source binding and execution custody.
 * The factory cannot turn an absent binding into an empty successful suggestion response.
 */
export declare function createPublicSuggestionOperations(config: Parameters<PublicFilterConsumerOperationsFactory>[0]): Promise<PublicSuggestionOperations>;
