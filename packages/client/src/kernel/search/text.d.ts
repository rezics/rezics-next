import { type TextNode } from '@rezics/search-text';
export { TEXT_LIMITS, TextSyntaxError, parseText, positiveText, textSyntaxProblem } from '@rezics/search-text';
export type { TextNode } from '@rezics/search-text';
export declare function admitText(input: unknown): TextNode;
/** Older string cursors interpreted operator characters. Preserve unambiguous bindings. */
export declare function bindTextOperand(input: import('@rezics/search-text').SearchText): string | {
    kind: 'term' | 'phrase';
    value: string;
} | {
    kind: 'not';
    child: TextNode;
} | {
    kind: 'and' | 'or';
    children: TextNode[];
} | {
    literal: string;
};
type TextQuery = {
    match: Record<string, {
        query: string;
        operator: 'and';
        _name?: string;
        zero_terms_query?: 'all';
        boost?: 0;
    }>;
} | {
    match_phrase: Record<string, {
        query: string;
        _name?: string;
    }>;
} | {
    bool: {
        must?: TextQuery[];
        must_not?: TextQuery[];
        should?: TextQuery[];
        minimum_should_match?: 1;
    };
};
export type TextLeaf = {
    name: string;
    kind: 'term' | 'phrase';
    value: string;
    negated: boolean;
};
export declare function textOperandQuery({ kind, value }: Extract<TextNode, {
    kind: 'term' | 'phrase';
}>, field: string, name?: string): TextQuery;
/** Only unquoted symbol operands can be neutral. A conjunction still needs a real positive match. */
export declare function conjunctiveSeparators(children: readonly TextNode[], negated: boolean): {
    neutral: Set<TextNode>;
    requireSymbol: boolean;
} | undefined;
export declare function compileText(node: TextNode, { field, prefix }: {
    field: string;
    prefix: string;
}): {
    query: Record<string, unknown>;
    leaves: TextLeaf[];
};
