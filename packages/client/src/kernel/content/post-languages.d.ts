export type PostLanguages = { sourceLanguage: string; sourceRevisionId: string; choices: TranslationPin[]; };
export type PostTranslation = TranslationPin & { title?: string; body: import('@rezics/document').DocumentSnapshot; };
export type TranslationPin = { language: string; revisionId: string; sourceRevisionId: string; };
