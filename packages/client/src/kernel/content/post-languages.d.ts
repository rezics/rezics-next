import { type DocumentSnapshot } from '@rezics/document';
export type TranslationInput = {
    sourceLanguage: string;
    language: string;
    title?: string;
};
export type TranslationPin = {
    language: string;
    revisionId: string;
    sourceRevisionId: string;
};
export type PostLanguages = {
    sourceLanguage: string;
    sourceRevisionId: string;
    choices: TranslationPin[];
};
export type PostTranslation = TranslationPin & {
    title?: string;
    body: DocumentSnapshot;
};
export declare const translationLimit = 32;
export declare function reviseOriginal(previous: PostLanguages | null, revisionId: string, original: DocumentSnapshot): {
    sourceLanguage: string;
    choices: TranslationPin[];
    sourceRevisionId: string;
} | null;
export declare function publishTranslation(previous: PostLanguages | null, head: string, revisionId: string, original: DocumentSnapshot, input: TranslationInput, body: DocumentSnapshot, opening: boolean): {
    translations: {
        sourceLanguage: string;
        sourceRevisionId: string;
        choices: TranslationPin[];
    };
    translation: {
        language: string;
        revisionId: string;
        sourceRevisionId: string;
        title?: string;
        body: DocumentSnapshot;
    };
};
