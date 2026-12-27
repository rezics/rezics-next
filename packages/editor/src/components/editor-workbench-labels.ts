/** Interface copy is independent of the language of authored content. */
export const editorWorkbenchLabels = {
  find: 'Find and replace',
  findDescription: 'Search this document. Replacements share the document’s undo history.',
  searchFor: 'Find text',
  replaceWith: 'Replace with',
  caseSensitive: 'Match case',
  wholeWord: 'Whole words',
  nextMatch: 'Next match',
  previousMatch: 'Previous match',
  replaceCurrent: 'Replace match',
  replaceAll: 'Replace all',
  noMatches: 'No matches',
  matchCount: '{current} of {total} matches',
  tooManyMatches: 'Too many matches. Use a more specific search before replacing all.',
  closeFind: 'Close find and replace',
  commandPalette: 'Commands',
  commandSearch: 'Search available commands',
  noCommands: 'No matching commands',
  outline: 'Outline and statistics',
  outlineEmpty: 'Headings will appear here.',
  outlineIssues: 'Heading issues',
  outlineEmptyHeading: 'Heading {number} is empty (H{level})',
  outlineSkippedHeading: 'Heading {number} jumps from H{previousLevel} to H{level}',
  outlineSkippedOpeningHeading: 'Heading {number} starts at H{level}, skipping earlier levels',
  wordCount: '{count} words',
  characterCount: '{count} characters',
  readingTime: '{count} min read',
  editorSettings: 'Editor settings',
  settingsDescription: 'Adjust your writing experience without changing document content.',
  pinnedCommands: 'Pinned commands',
  close: 'Close',
};

export const editorSourceLabels = {
  editBlockSource: 'Edit block Markdown',
  sourceDescription: 'Edit one block with bold, italic, inline code or a code fence. Other blocks stay unchanged.',
  sourceInput: 'Block Markdown source',
  sourceScripts: 'Enable ^superscript^ and ~subscript~ before editing',
  sourceScriptsRequired: 'This block needs superscript and subscript syntax to keep its formatting.',
  sourceUnavailable:
    'Select one top-level paragraph, heading or code block that can be edited as Markdown without losing formatting.',
  sourceInvalid: 'Keep the same block type and use supported formatting. No changes were applied.',
  sourceStale: 'The document changed while this was open. Copy your source or reopen the block to try again.',
};

export type EditorSourceLabels = { readonly [K in keyof typeof editorSourceLabels]: string };
export type EditorWorkbenchLabels = {
  readonly [K in keyof typeof editorWorkbenchLabels]: string;
} & Partial<EditorSourceLabels>;

export function editorLabel(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, key: string) => String(values[key] ?? placeholder));
}
