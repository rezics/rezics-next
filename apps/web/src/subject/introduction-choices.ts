import { aboutPostStatement } from '@rezics/definitions/about-post';
import { editCandidateDraft, type CandidateDraft } from './candidate-draft';

/** Selection replaces a whole Context slot. Keep all other languages and explicit omissions across rereads. */
export function introductionChoices(choices: ReadonlyMap<string, { statement: unknown }>) {
  const language = (id: string) => aboutPostStatement(choices.get(id)?.statement)?.language;
  const matches = (draft: CandidateDraft, lang: string) =>
    draft.selection.filter((entry) => language(entry.candidate) === lang);
  return {
    valid(draft: CandidateDraft) {
      const languages = draft.selection.map((entry) => language(entry.candidate));
      return !languages.includes(undefined) && new Set(languages).size === languages.length;
    },
    canAdd(draft: CandidateDraft, choice: string, maximum: number) {
      const lang = language(choice);
      return !!lang && (draft.selection.length < maximum || matches(draft, lang).length > 0);
    },
    select(draft: CandidateDraft, choice: string) {
      const lang = language(choice);
      if (!lang) return draft;
      let next = draft;
      for (const { candidate } of matches(draft, lang)) next = editCandidateDraft(next, candidate, null);
      return editCandidateDraft(next, choice, 'normal');
    },
  };
}
