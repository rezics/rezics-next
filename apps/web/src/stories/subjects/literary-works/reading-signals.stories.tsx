import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback } from 'react';
import { setLibraryProgressStoryMode } from '../../../kernel/fake/library-progress-story';
import { prepareReadingSignals } from '../../../kernel/fake/reading-signals';
import { book, bookEditions, bookSummary, bookSubjectMap } from '../../../kernel/fixtures/book-showcase';
import accounts from '../../../kernel/recorded/accounts.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';
import { prepareBookVisit } from '../../support/book-showcase-story';

function Visit({ scenario }: { scenario: 'rich' | 'empty' | 'conflict' | 'author' }) {
  const id = scenario === 'empty' ? bookEditions[2]!.id : book.id;
  const locale = getLocale();
  const prepareFixture = useCallback(() => {
    const end = prepareBookVisit('rich', true);
    const credit = scenario === 'author' ? bookSubjectMap.get(id)?.statements['schema:author']?.[0]?.id : undefined;
    // The shelf status for this book has no corresponding session yet.
    setLibraryProgressStoryMode('owner-empty');
    const release = prepareReadingSignals(id, scenario, credit);
    return () => {
      setLibraryProgressStoryMode('recorded');
      release();
      end();
    };
  }, [id, scenario]);
  return (
    <PageStory
      accountId={accounts.accounts[0]!.id}
      visitor="Signed In"
      credentialMode="session"
      path={subjectViewHref({ id, label: bookSummary(id, locale).label.value }, locale, 'overview')}
      prepareFixture={prepareFixture}
      audienceFixture="book"
      ratingsFixture="subject-ratings-global"
    />
  );
}

const meta = {
  title: 'Subjects/Literary Works/Reading feedback',
  id: 'pages-subjects-reading-signals',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Illustrative reports on an invented work. Open How it reads on the book or its edition. Save privately, reopen to share, or withdraw. Warnings may reveal plot details.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Book: Story = { render: () => <Visit scenario="rich" /> };
export const Edition: Story = { render: () => <Visit scenario="empty" /> };
export const ChangedElsewhere: Story = { render: () => <Visit scenario="conflict" /> };

export const Author: Story = {
  render: () => <Visit scenario="author" />,
  parameters: {
    docs: {
      description: {
        story:
          'The signed-in account represents the first author. Pick that credit to publish a declaration. Choosing the other credit is denied.',
      },
    },
  },
};
