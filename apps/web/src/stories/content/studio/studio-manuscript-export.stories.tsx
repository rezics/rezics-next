import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { ownDraftStoryPage } from '../../../kernel/fake/own-drafts';
import { hostedOutlineWindowNative } from '../../../studio/hosted-actions';
import { manuscriptNative } from '../../../studio/manuscript-actions';
import { PageStory } from '../../page';
import { author, bookPath, manuscriptPreview, prepareManuscript } from './studio-manuscript-fixture';

const longBook = prepareManuscript('export-long');
const book = prepareManuscript('export');
function start() {
  const release = book();
  const prior = globalThis.fetch;
  const recorded = new Proxy(prior, {
    apply(fetch, _receiver, [input, init]: [RequestInfo | URL, RequestInit?]) {
      const url = new URL(input instanceof Request ? input.url : input, window.location.href);
      if (url.origin === storyKernelOrigin && url.pathname === '/v1/accounts/' + author.accountId + '/drafts')
        return Promise.resolve(Response.json(ownDraftStoryPage([])));
      return fetch(input, init);
    },
  });
  globalThis.fetch = recorded;
  return () => {
    if (globalThis.fetch === recorded) globalThis.fetch = prior;
    release();
  };
}

function stopAtChapter(number: number, missingVersion = false) {
  return () => {
    const release = book();
    const read = manuscriptNative.readDocument;
    let remaining = number;
    manuscriptNative.readDocument = async (data, signal) => {
      if (data.revisionId && data.documentId !== data.catalogueId && --remaining === 0)
        return {
          ok: false,
          error: { kind: 'unavailable', message: '', ...(missingVersion ? { notFound: true as const } : {}) },
        };
      return read(data, signal);
    };
    return () => {
      manuscriptNative.readDocument = read;
      release();
    };
  };
}

const interrupted = stopAtChapter(21);
const missingVersion = stopAtChapter(2, true);
const changed = prepareManuscript('export-changed');

function missing() {
  const release = book();
  const read = hostedOutlineWindowNative.readOutlineWindow;
  hostedOutlineWindowNative.readOutlineWindow = async (data, signal) => {
    const page = await read(data, signal);
    if (page.ok && data.cursor) {
      const slot = page.value.items.at(-1);
      if (slot?.kind === 'chapter') {
        const { kind, parentId, position, occurrenceId } = slot;
        page.value.items[page.value.items.length - 1] = {
          kind,
          parentId,
          position,
          occurrenceId,
          availability: 'unavailable',
        };
      }
    }
    return page;
  };
  return () => {
    hostedOutlineWindowNative.readOutlineWindow = read;
    release();
  };
}

const meta = {
  title: 'Studio/Books/Export manuscript',
  id: 'pages-studio-manuscript-export',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A private original Book with 21 chapters. Resume the draft, return to Chapter drafts and export The Last Ferry. Compare the two night watches. Chapter 13 is unfinished. Exclude it and check the transition from 12 to 14 in the file. The first chapter has a newer save and a French version. Choose chapters 1–1 and fr for the translated copy. Chapter 2 has no French version.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const PrivateBook: Story = {
  name: 'From Studio to a private copy',
  render: () => <PageStory path="/studio" {...manuscriptPreview} prepareFixture={start} />,
};

const proof = prepareManuscript('export-proof');

export const PaperProof: Story = {
  name: 'Proof chapters 12 and 14 across a page break',
  render: () => <PageStory path={bookPath + '&chapter=drafts'} {...manuscriptPreview} prepareFixture={proof} />,
};

const epub = prepareManuscript('export-epub');

export const EpubProof: Story = {
  name: 'Read both night watches in an EPUB proof',
  render: () => <PageStory path={bookPath + '&chapter=drafts'} {...manuscriptPreview} prepareFixture={epub} />,
};

const openingOnly = prepareManuscript('saved');

export const OpeningOnly: Story = {
  name: 'Opening with no placed chapters',
  render: () => <PageStory path={bookPath} {...manuscriptPreview} prepareFixture={openingOnly} />,
};

export const Interrupted: Story = {
  name: 'Resume at the last chapter',
  render: () => <PageStory path={bookPath} {...manuscriptPreview} prepareFixture={interrupted} />,
};

export const MissingVersion: Story = {
  name: 'Missing pinned version at chapter two',
  render: () => (
    <PageStory path={bookPath + '&chapter=drafts'} {...manuscriptPreview} prepareFixture={missingVersion} />
  ),
};

export const Withheld: Story = {
  name: 'Unavailable chapter on a later page',
  render: () => <PageStory path={bookPath + '&chapter=drafts'} {...manuscriptPreview} prepareFixture={missing} />,
};

export const LongManuscript: Story = {
  name: '521 chapters across 27 outline pages',
  render: () => <PageStory path={bookPath + '&chapter=drafts'} {...manuscriptPreview} prepareFixture={longBook} />,
};

export const ChangedOutline: Story = {
  name: 'First two chapters trade places before delivery',
  render: () => <PageStory path={bookPath} {...manuscriptPreview} prepareFixture={changed} />,
};

const returnBook = prepareManuscript('export-return');

export const ReturnSelection: Story = {
  name: 'Reopen a selection after another night watch',
  parameters: {
    docs: {
      description: {
        story:
          'Save a selection of 12 and 14 in From Studio to a private copy. Here, choose chapters and open the selection against the full book. A new interlude takes position 12, the unfinished night watch moves to 14 and the windows chapter has a new name. The last chapter has revised text.',
      },
    },
  },
  render: () => <PageStory path={bookPath + '&chapter=drafts'} {...manuscriptPreview} prepareFixture={returnBook} />,
};
