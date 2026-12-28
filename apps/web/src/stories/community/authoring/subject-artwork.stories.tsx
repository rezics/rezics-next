import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { SubjectBoard } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { prepareGameShowcase } from '../../../kernel/fake/game-showcase';
import { game } from '../../../kernel/fixtures/game-showcase';
import { m } from '../../../paraglide/messages.js';
import { BoardLayout } from '../../../threads/subject-boards/layout';
import { boardNames } from '../../../threads/subject-boards/editor-input';
import { PreviewScope, usePreviews } from '../../../threads/subject-boards/preview-scope';
import { Preview } from '../../../threads/subject-boards/preview';
import { Workshop } from '../../../threads/subject-boards/workshop';
import { PatternStory } from '../../page';

function ArtworkBoard() {
  const [board, save] = useState<SubjectBoard>({
    kind: 'grid',
    title: game.label,
    rows: [''],
    columns: ['', ''],
    colors: [],
    slots: ['5:7', '16:9'],
    items: [
      { key: 'jacket', subjectId: game.id, cell: 0, style: { ratio: '5:7' } },
      { key: 'title', subjectId: game.id, cell: 1, style: { ratio: '16:9' } },
    ],
    style: { role: 'cover', size: 220, mode: 'image' },
    gap: 12,
  });
  const [editing, edit] = useState(false);
  const records = usePreviews([game.id]);
  return (
    <main className="mx-auto grid max-w-2xl gap-4 px-4 py-10">
      <Button variant="outline" className="justify-self-start" onClick={() => edit(true)}>
        {m.board_preview_edit({ name: boardNames()[board.kind] })}
      </Button>
      <BoardLayout
        board={board}
        renderItem={(entry) => (
          <Preview
            entry={entry}
            linked
            placement={board.kind}
            defaults={board.style}
            record={records.get(entry.subjectId)}
          />
        )}
      />
      {editing && (
        <Workshop
          initial={board}
          upload={undefined}
          cancel={() => edit(false)}
          save={(next) => {
            save(next);
            edit(false);
            return true;
          }}
        />
      )}
    </main>
  );
}

const meta = {
  title: 'Community/Authoring/Subject Artwork',
  parameters: { layout: 'fullscreen' },
  beforeEach: () => prepareGameShowcase('covers', 'show'),
} satisfies Meta;
export default meta;

export const Frames: StoryObj<typeof meta> = {
  render: () => (
    <PatternStory visitor="Signed In">
      <PreviewScope>
        <ArtworkBoard />
      </PreviewScope>
    </PatternStory>
  ),
};
