import { m } from '../paraglide/messages.js';

export function knowledgeSectionLabels() {
  return {
    arrange: m.knowledge_page_sections_arrange(),
    description: m.knowledge_page_sections_description(),
    find: m.knowledge_page_sections_find(),
    move: m.knowledge_page_sections_move(),
    after: (title: string) => m.knowledge_page_sections_after({ title }),
    before: (title: string) => m.knowledge_page_sections_before({ title }),
    previous: m.editor_behavior_move_previous_page(),
    next: m.editor_behavior_move_next_page(),
    split: m.knowledge_page_sections_split(),
    stale: m.knowledge_page_sections_stale(),
    empty: m.editor_workbench_no_matches(),
    close: m.editor_workbench_close(),
    cancel: m.editor_cancel(),
  };
}
