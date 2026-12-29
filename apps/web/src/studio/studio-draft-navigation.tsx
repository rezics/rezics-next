import { useId } from 'react';
import { FileText } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { SidebarMenu, SidebarMenuItem } from '@rezics/ui/shadcn/sidebar';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { draftChoices } from '../threads/own-drafts/choices';
import type { StudioDocument } from './contract';
import './studio-navigation.css';

/** The editor, its switch confirmation and the sidebar use the same admitted page. */
export function studioDraftChoices(documents: readonly StudioDocument[], locale: Locale) {
  const options = { locale };
  return draftChoices(documents, locale, (document) => {
    const title =
      document.title.trim() ||
      (document.openable === false
        ? m.own_drafts_selection_unavailable({}, options)
        : m.own_drafts_no_title({}, options));
    const status =
      document.openable === false
        ? m.studio_account_continue_drafts({}, options)
        : document.state === 'published'
          ? m.studio_workspace_published_document({}, options)
          : document.state === 'protected'
            ? m.studio_workspace_protected_document({}, options)
            : document.state === 'taken_down'
              ? m.studio_workspace_taken_down({}, options)
              : m.studio_workspace_private_draft({}, options);
    return {
      id: document.postId,
      title,
      context: [status, document.destination?.label].filter(Boolean).join(' · '),
      savedAt: document.updatedAt,
    };
  });
}

export function StudioDraftNavigation({
  choices,
  activePostId,
  disabled,
  onOpen,
}: {
  choices: ReturnType<typeof studioDraftChoices>;
  activePostId: string | null;
  disabled: boolean;
  onOpen: (postId: string, title: string) => void;
}) {
  return (
    <SidebarMenu className="studio-navigation-branch">
      {choices.map((choice) => (
        <DraftEntry
          key={choice.row.postId}
          choice={choice}
          active={activePostId === choice.row.postId}
          disabled={disabled}
          onOpen={onOpen}
        />
      ))}
    </SidebarMenu>
  );
}

function DraftEntry({
  choice,
  active,
  disabled,
  onOpen,
}: {
  choice: ReturnType<typeof studioDraftChoices>[number];
  active: boolean;
  disabled: boolean;
  onOpen: (postId: string, title: string) => void;
}) {
  const id = useId();
  const { row: document, title, detail, repeated } = choice;
  return (
    <SidebarMenuItem>
      <Button
        type="button"
        variant="ghost"
        size="lg"
        className="ui-control-lg studio-navigation-row min-w-0 max-w-full"
        aria-current={active ? 'page' : undefined}
        aria-labelledby={`${id}-title ${id}-status`}
        disabled={disabled || document.openable === false}
        onClick={() => onOpen(document.postId, repeated ? `${title} · ${detail}` : title)}
      >
        <FileText aria-hidden="true" />
        <span className="studio-navigation-document-copy min-w-0">
          <span id={`${id}-title`} className="min-w-0 [overflow-wrap:anywhere]">
            {title}
          </span>{' '}
          <span id={`${id}-status`} className="studio-navigation-document-state min-w-0 [overflow-wrap:anywhere]">
            {detail}
          </span>
        </span>
      </Button>
    </SidebarMenuItem>
  );
}
