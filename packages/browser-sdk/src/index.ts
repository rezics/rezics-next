export { createScriptPanel } from './panel';

/** Names in the user script header and the review screen. */
export const grants = {
  'GM.getValue': 'Read values saved by this release across its selected sites.',
  'GM.setValue': 'Save local values for this release.',
  'GM.deleteValue': 'Delete saved values.',
  'GM.listValues': 'List its saved keys.',
  'GM.addStyle': 'Add a style sheet to the page.',
  'GM.registerMenuCommand': 'Show a command in the page menu.',
  'GM.notification': 'Show a temporary notice on the page.',
  'RZ.ui': 'Add a button or a label on the page.',
  'RZ.i18n': 'Read the browser language preferences.',
  'RZ.extract': 'Read selected text and headings on this page.',
  'RZ.conversation': 'Import a supplied transcript or a single conversation export.',
  'RZ.document': 'Create REZICS document snapshots from text.',
  'RZ.convert': 'Convert Markdown into readable text.',
  'RZ.export': 'Propose a text download.',
  'RZ.subjects.search': 'Propose a Subject search.',
  'RZ.library': 'Propose a work to find and save in Library.',
  'RZ.notes': 'Propose a note to copy to Knowledge.',
} as const;

export type Grant = keyof typeof grants;
export type ReviewAction = 'RZ.export' | 'RZ.subjects.search' | 'RZ.library' | 'RZ.notes';
export type Request = {
  id: string;
  installation: string;
  name: string;
  version: string;
  origin: string;
  action: ReviewAction;
  text: string;
};

export const textLimit = 16_384;

export function checkedText(input: unknown, limit = textLimit): string {
  if (typeof input !== 'string' || !input.trim() || input.length > limit || !input.isWellFormed())
    throw new Error(`Enter between 1 and ${limit} characters.`);
  return input;
}

/** Reconstruct the decision from admitted fields. Never accept a target URL, file path or HTML. */
export function proposal(action: Grant, input: unknown): Pick<Request, 'action' | 'text'> {
  switch (action) {
    case 'RZ.subjects.search':
    case 'RZ.library':
      return { action, text: checkedText(input, 200).trim() };
    case 'RZ.export':
    case 'RZ.notes':
      return { action, text: checkedText(input) };
    default:
      throw new Error('This action has no handoff.');
  }
}

export function destination(request: Pick<Request, 'action' | 'text'>) {
  switch (request.action) {
    case 'RZ.subjects.search':
    case 'RZ.library':
      return 'https://rezics.com/en/search?q=' + encodeURIComponent(request.text);
    case 'RZ.notes':
      return 'https://rezics.com/en/knowledge';
    case 'RZ.export':
      return null;
  }
}
