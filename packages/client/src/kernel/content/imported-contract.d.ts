export type ImportedSource = { readonly source: string; readonly external_id: string; readonly record_revision: string; readonly digest: string; readonly converter_revision: string; readonly field_group: ImportedFieldGroup; readonly references: readonly SourceReference[]; };
export type Rights = { readonly license: string; readonly obligations: readonly string[]; readonly attribution: string; };
export type ImportedFieldGroup = 'cover' | 'facts' | 'summary';
export type SourceReference = { parts: ({ property: { id: string; }; value: { type: 'value'; content: unknown; }; } | { property: { id: string; }; value: { type: 'somevalue'; } | { type: 'novalue'; }; })[]; };
