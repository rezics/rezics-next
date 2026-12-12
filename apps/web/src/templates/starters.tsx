import { fromPlainText, type BoardLayoutKind } from '@rezics/document';
import { templateBoards, type TemplateDefinition } from '@rezics/document/templates';
import type { TemplateKind } from '@rezics/document/template-library';
import { Button } from '@rezics/ui/shadcn/button';
import { BookOpen, Grid3X3, ListOrdered, Rows3, Table2, ThumbsUp } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { createBoard } from '../threads/subject-boards/layout';
import { boardNames } from '../threads/subject-boards/model';
import { boardTemplate } from '../threads/template-application';
import { actionClass } from './visit';

type Layout = BoardLayoutKind | 'reaction' | 'review';

function ratings() {
  return [m.tpl_starter_like(), m.tpl_starter_fair(), m.tpl_starter_pass()];
}

export function starterDefinition(layout: Layout, label: string): TemplateDefinition {
  if (layout === 'review')
    return {
      format: 1,
      body: fromPlainText('{{work}} · {{rating}}\n{{note}}', 'blocks'),
      fields: [
        { key: 'work', label: m.home_card_kind_subject(), type: 'subject', required: true },
        { key: 'rating', label: m.review_rating_choose(), type: 'choice', options: ratings(), required: true },
        { key: 'note', label, type: 'text', required: false },
      ],
    };
  const board = createBoard(layout === 'reaction' ? 'tier' : layout);
  if (layout === 'reaction') {
    board.rows = ratings();
    board.colors = [board.colors[0]!, board.colors[2]!, board.colors[4]!];
  }
  const definition = boardTemplate(board, label);
  const { id } = templateBoards(definition.body)[0]!;
  return {
    ...definition,
    fields: [{ type: 'subjects', boardId: id, key: 'candidates', label: m.tpl_gallery_list(), required: false }],
  };
}

export function TemplateStarters({
  kinds,
  choose,
}: {
  kinds: TemplateKind[];
  choose: (definition: TemplateDefinition, title: string) => void;
}) {
  const names = boardNames();
  const starters = [
    ['tier', names.tier + ' · SS–C', Rows3],
    ['reaction', ratings().join(' / '), ThumbsUp],
    ['ranking', names.ranking, ListOrdered],
    ['grid', names.grid + ' · 3×3', Grid3X3],
    ['matrix', names.matrix, Table2],
    ['review', m.tpl_starter_review(), BookOpen],
  ] as const;
  if (!kinds.length) return null;
  return (
    <fieldset className="flex min-w-0 flex-wrap gap-2">
      <legend className="mb-2 font-medium">{m.tpl_starter_heading()}</legend>
      {starters.map(([layout, label, Icon]) =>
        kinds.includes(layout === 'review' ? 'document' : 'board') ? (
          <Button
            key={layout}
            type="button"
            variant="outline"
            size="sm"
            className={actionClass}
            onClick={() => choose(starterDefinition(layout, label), label)}
          >
            <Icon aria-hidden />
            {label}
          </Button>
        ) : null,
      )}
    </fieldset>
  );
}
