import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ContentItem, ContentItemFrame, ContentItemTitleLink } from '../../src/components/content-item.tsx';
import { CoverCard, CoverGrid } from '../../src/components/cover-card.tsx';
import { MemberListRow, MemberReadingItem } from '../../src/components/list-presentation.tsx';
import { ShelfList, ShelfListRow } from '../../src/components/shelf-list.tsx';

const subject = { id: 'lake', title: 'The Lake', types: ['schema:Book'] };
const cover = { subject, cover: null, src: () => '' };

function ReadingShelf() {
  const [selected, setSelected] = useState(false);
  const [chapter, setChapter] = useState(2);
  const [expanded, setExpanded] = useState(false);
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
      <ul aria-label="Related works">
        <MemberListRow
          title="Film adaptation"
          subject={{ id: 'film', title: 'Film adaptation', types: ['schema:Movie'] }}
          listPresentation={{ imageAspect: 'landscape', keyFacts: [] }}
          href="#film"
          cover={{
            media: 'film',
            width: 640,
            height: 640,
            variants: [{ format: 'webp', width: 640 }],
            placeholder: { color: '#465c72', thumbhash: '' },
            focalPoint: null,
            credit: null,
            withheld: 'suitability',
          }}
          src={() =>
            'data:image/svg+xml,' +
            encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"/>')
          }
        />
        <MemberReadingItem
          layout="list"
          title={'A translated title '.repeat(14)}
          href="#translation"
          occurrenceLabel="Translation, item 2"
          cover={{ ...cover, subject: { ...subject, id: 'translation', title: 'A translated title' } }}
          position="Item 2"
          metadata={<p>{'A long summary. '.repeat(100)}</p>}
          detailId="translation-detail"
          expanded={expanded}
          inspectLabel="Inspect"
          onInspect={() => setExpanded(!expanded)}
          onClose={() => setExpanded(false)}
          detail={expanded && <p id="translation-detail">Translator notes</p>}
        />
      </ul>
      <ContentItemFrame as="div" role="region" aria-label="Reader review">
        <ContentItemTitleLink href="#review" stretch={false}>
          The two endings
        </ContentItemTitleLink>
        <p>Reading the last chapter again changed my mind.</p>
        <ul>
          <ContentItem title="Closing discussion" href="#discussion" preview="Read the replies" />
          <ContentItem title="Archived discussion" />
        </ul>
      </ContentItemFrame>
    </>
  );
}

createRoot(document.getElementById('app')!).render(<ReadingShelf />);
