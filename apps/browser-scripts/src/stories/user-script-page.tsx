import { useLayoutEffect, useRef } from 'react';
import { createScriptPanel } from '@rezics/browser-sdk';
import classics from '../../../../fixtures/literature/classics.json';
import { BrowserFrame } from '../../../browser-extension/src/stories/browser-frame';
import { wiki } from '../../../browser-extension/src/stories/capture/fixtures';
import '../../../browser-extension/src/stories/capture/website.css';

const book = classics.works.find((work) => work.key === 'ulysses')!;

function ReadingPage() {
  return (
    <>
      <header>
        <strong>{wiki.site}</strong>
        <span>The free encyclopedia</span>
      </header>
      <article>
        <h1>{wiki.title}</h1>
        <span className="byline">{wiki.author}</span>
        <section id="mw-content-text">
          <p>{wiki.intro}</p>
          <h2>{wiki.heading}</h2>
          <p>
            {wiki.passage} {wiki.detail}
          </p>
          <p>{wiki.closing}</p>
          <h2>Reading a tide table</h2>
          <p>
            A tide table lists the times of high and low water for a particular port. An entry gives the height of the
            water relative to a local reference point. The difference between the height of a high tide and that of the
            following low tide is the tidal range. A harbour with a large range may look quite different at opposite
            ends of the cycle.
          </p>
          <p>
            Consider a ferry that passes a stone pier at the mouth of a river. At high water, the passengers can step
            directly onto the upper landing. At low water, they approach the lower steps beneath the landing. Across the
            bay, another ferry may still be using the upper landing. The two crews consult separate tables, each for the
            station nearest its own berth.
          </p>
          <p>
            The entries for successive days also shift. A photograph taken at the same hour each morning can show the
            changing position of the waterline against the same steps.
          </p>
        </section>
      </article>
      <footer>Last edited {wiki.published}</footer>
    </>
  );
}

function BookPage() {
  return (
    <>
      <header>
        <strong>Open Library</strong>
        <span>Works</span>
      </header>
      <article>
        <h1 className="work-title">{book.title.en}</h1>
        <span className="byline">
          by {book.author.label.en} · First published in {book.year}
        </span>
        <p>{book.synopsis.en}</p>
        <h2>People</h2>
        <p>
          {book.characters
            .slice(0, 5)
            .map((person) => person.label.en)
            .join(', ')}
        </p>
        <h2>Read online</h2>
        <p>
          <a href={book.source} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>
            English text at Project Gutenberg
          </a>
        </p>
      </article>
    </>
  );
}

export function UserScriptPage({ script }: { script: 'reading' | 'finder' }) {
  const container = useRef<HTMLDivElement>(null);
  const reading = script === 'reading';
  useLayoutEffect(() => {
    const site = container.current!;
    const controls = createScriptPanel(reading ? 'Reading time' : 'Book finder', site);
    if (reading) {
      const words = site.querySelector<HTMLElement>('#mw-content-text')!.innerText.trim().split(/\s+/u).length;
      const estimate = controls.ui.label('');
      const show = (pace: number) => {
        estimate.textContent = Math.ceil(words / pace) + ' min read';
      };
      show(230);
      for (const pace of [180, 230, 300]) {
        controls.registerMenuCommand(pace + ' words per minute', () => show(pace));
      }
    } else {
      controls.ui.button('Find for Library', () => {
        controls.notification('Open REZICS Scripts to review the title.');
      });
    }
    return controls.dispose;
  }, [reading]);

  return (
    <BrowserFrame
      url={reading ? wiki.url : 'https://openlibrary.org/works/OL00000401W/Ulysses'}
      site={
        <div ref={container} style={{ position: 'relative' }}>
          <div
            className="demo-article"
            tabIndex={0}
            style={{
              height: 'calc(100dvh - 52px)',
              overflowY: 'auto',
              paddingInline: 'max(18px, (100% - 48rem) / 2)',
              paddingBottom: '8rem',
            }}
          >
            {reading ? <ReadingPage /> : <BookPage />}
          </div>
        </div>
      }
    />
  );
}
