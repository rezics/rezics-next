import type { TemplateCard, TemplateKind, TemplateVisibility } from '@rezics/document/template-library';
import { Button } from '@rezics/ui/shadcn/button';
import { Bookmark, BookmarkCheck, FileText, LayoutGrid } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { languageName } from '../subject/language';
import { Preview } from '../threads/subject-boards/preview';
import { usePreviews } from '../threads/subject-boards/preview-scope';
import { useTemplateVisit, useTemplateWrite } from './visit';

export const kindNames = (): Record<TemplateKind, string> => ({
  board: m.board_preview_board(),
  document: m.tpl_gallery_document(),
});
export const visibilityNames = (): Record<TemplateVisibility, string> => ({
  realm: m.tpl_gallery_realm(),
  private: m.tpl_gallery_private(),
  public: m.tpl_gallery_public(),
});

export function SubjectName({ id, href }: { id: string; href?: string }) {
  const batch = usePreviews([id]);
  const content = <Preview entry={{ subjectId: id }} placement="table" record={batch.get(id)} />;
  return batch.error(id) ? (
    <Button className="ui-control-sm" type="button" size="sm" variant="ghost" onClick={() => batch.retry()}>
      {m.board_directory_retry()}
    </Button>
  ) : href ? (
    <a className="max-w-full rounded-md bg-muted p-1" href={href}>
      {content}
    </a>
  ) : (
    content
  );
}

export function TemplateInfo({ card, compact }: { card: TemplateCard; compact?: boolean }) {
  const Icon = card.kind === 'board' ? LayoutGrid : FileText;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      <span className="inline-flex items-center gap-1">
        <Icon className="size-4" aria-hidden />
        {kindNames()[card.kind]}
      </span>
      <span>{languageName(card.language, getLocale()) ?? card.language}</span>
      <span>{m.tpl_gallery_revision({ revision: card.revision })}</span>
      <span>
        {card.retired
          ? m.tpl_gallery_retired()
          : card.published === card.revision
            ? visibilityNames()[card.visibility]
            : m.tpl_gallery_draft()}
      </span>
      {!compact && <span>{m.tpl_gallery_stats({ uses: card.uses, saves: card.saves })}</span>}
    </div>
  );
}

export function Favorite({ card, compact }: { card: TemplateCard; compact?: boolean }) {
  const visit = useTemplateVisit();
  const command = useTemplateWrite();
  if (
    !visit.writable ||
    card.published !== card.revision ||
    card.retired ||
    !visit.capabilities.kinds.includes(card.kind)
  )
    return null;
  const Icon = card.saved ? BookmarkCheck : Bookmark;
  const label = card.saved ? m.tpl_gallery_unsave() : m.tpl_gallery_save();
  return (
    <div className={compact && !command.notice ? 'shrink-0' : 'min-w-0 max-w-40'}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={compact ? 'size-10' : 'ui-control-sm'}
        disabled={command.busy}
        aria-pressed={card.saved}
        aria-label={compact ? label + ' · ' + card.title : label}
        title={label}
        onClick={() => void command.send({ action: 'save', id: card.id, saved: !card.saved }, () => {})}
      >
        <Icon aria-hidden />
        {!compact && label}
      </Button>
      {command.notice}
    </div>
  );
}
