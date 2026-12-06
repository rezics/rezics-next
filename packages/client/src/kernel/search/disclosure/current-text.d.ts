import type { IndexedSubject, RelationFacetMatch } from '../source.ts';
import { type TextNode } from '../text.ts';
import { CJK_ANALYZER, NAME_PREFIX_ANALYZER, type EngineToken } from './admission.ts';
export type CurrentTextAnalyzer = typeof CJK_ANALYZER | typeof NAME_PREFIX_ANALYZER;
export type CurrentTextAnalysis = (analyzer: CurrentTextAnalyzer, texts: readonly string[]) => Promise<readonly (readonly EngineToken[])[]>;
export declare const CURRENT_TEXT_LIMITS: Readonly<{
    scanBytes: number;
    batchBytes: number;
    batchesPerSubject: 9;
    subjectsPerGroup: 16;
    concurrency: 16;
    retainedValues: 4096;
    retainedBytes: number;
}>;
/** Analyze current native text with the same analyzer installed on the queried Search generation. */
export declare function createCurrentTextMatcher(analyzeCurrent: CurrentTextAnalysis): {
    matchesText: (subject: IndexedSubject, query: TextNode) => Promise<RelationFacetMatch>;
    matchesTexts: (subjects: readonly IndexedSubject[], query: TextNode) => Promise<RelationFacetMatch[]>;
    matchesPrefix: (subject: IndexedSubject, prefix: string) => Promise<RelationFacetMatch>;
};
/** Keep pending work inside each caller. Publish completed tokens after its native incarnation check succeeds. */
export declare function createRetainedCurrentTextMatchers(): (index: string, indexUuid: string, analyze: CurrentTextAnalysis) => {
    matcher: {
        matchesText: (subject: IndexedSubject, query: TextNode) => Promise<RelationFacetMatch>;
        matchesTexts: (subjects: readonly IndexedSubject[], query: TextNode) => Promise<RelationFacetMatch[]>;
        matchesPrefix: (subject: IndexedSubject, prefix: string) => Promise<RelationFacetMatch>;
    };
    retain: () => void;
};
