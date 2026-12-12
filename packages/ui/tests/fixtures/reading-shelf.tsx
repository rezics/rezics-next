import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CoverCard, CoverGrid } from '../../src/components/cover-card.tsx';
import { ShelfList, ShelfListRow } from '../../src/components/shelf-list.tsx';

const subject = { id: 'lake', title: 'The Lake', types: ['schema:Book'] };
const cover = { subject, cover: null, src: () => '' };

function ReadingShelf() {
  const [selected, setSelected] = useState(false);
  const [chapter, setChapter] = useState(2);
  const [saved, setSaved] = useState(false);
  return (
    <>
      <ShelfList>
        <ShelfListRow
          title={subject.title}
          href="#lake"
          cover={cover}
          selectable
          selected={selected}
          onSelectedChange={setSelected}
          labels={{ select: 'Select The Lake', menu: 'Book actions' }}
          meta={<a href="#author">A. Author</a>}
          status={<a href="#reading">Reading</a>}
          progress={{ value: chapter / 4, label: `Chapter ${chapter}` }}
          stepper={{
            decreaseLabel: 'Previous chapter',
            increaseLabel: 'Next chapter',
            onStep: (delta) => setChapter((current) => current + delta),
          }}
          menuEntries={[{ type: 'item', label: 'Save for later', onSelect: () => setSaved(true) }]}
          date="Today"
        />
      </ShelfList>
      <output>{saved ? 'Saved' : 'Unsaved'}</output>
      <div style={{ width: 120 }}>
        <CoverGrid density="small" ratio="5:7">
          <CoverCard
            title={subject.title}
            href="#work"
            cover={cover}
            secondary={<a href="#series">Series</a>}
            state={<button onClick={() => setChapter(1)}>Restart</button>}
          />
        </CoverGrid>
      </div>
    </>
  );
}

createRoot(document.getElementById('app')!).render(<ReadingShelf />);
