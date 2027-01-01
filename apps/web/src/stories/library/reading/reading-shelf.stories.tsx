import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { prepareBookChoice } from '../../../kernel/fake/book-choice';
import accounts from '../../../kernel/recorded/accounts.json';
import type { BookCandidate, ReadingSession } from '@rezics/client/reading-shelf';
import { book, bookId, editionSpecs } from '../../../kernel/fixtures/book-showcase';
import type { ShelfChoice, ShelfPort } from '../../../library/reading-shelf/contract';
import { ReadingShelf } from '../../../library/reading-shelf/view';
import { PatternStory } from '../../page';

export default {
  title: 'Library/Reading/Books by work',
  id: 'pages-library-books-by-work',
  parameters: { layout: 'padded' },
  beforeEach: () => prepareStoryServerRequests(),
} satisfies Meta;

type Example = 'shelf' | 'editions' | 'next' | 'empty' | 'retry';

const accountId = accounts.accounts[0]!.id;

function library(example: Example) {
  const books = editionSpecs.map(([name, language], index): BookCandidate => {
    const subjectId = bookId(100 + index);
    const sessions = [1, 2, 3].map((n): ReadingSession => ({
      id: bookId(200 + n),
      canOpen: true,
      subjectId,
      versionSubjectId: null,
      versionTitle: null,
      state: n === 1 ? 'active' : 'completed',
      unit: 'page',
      amount: n === 1 ? '135' : '384',
      total: '384',
      mode: 'scalar_amount',
      completedUnitCount: 0,
      position: null,
      locator: null,
      unitLabel: 'pages',
      startedAt: `202${7 - n}-01-09T00:00:00Z`,
      completedAt: n === 1 ? null : `202${7 - n}-02-11T00:00:00Z`,
    }));
    const unplanned = example === 'retry' && index === 1;
    return {
      subjectId,
      title: example === 'next' && (index === 2 || index === 3) ? 'English translation' : name,
      type: 'bf:Instance',
      languages: [language],
      workId: book.id,
      workTitle: book.label,
      characterCount: index === 0 ? 160000 : null,
      cover: null,
      entryKnown: true,
      state: index === 0 ? 'completed' : unplanned ? null : 'planned',
      revision: unplanned ? null : 1,
      incarnationId: unplanned ? null : bookId(300 + index),
      planned: index !== 0 && !unplanned,
      started: index === 0,
      read: index === 0,
      owned: index === 0,
      purchased: index === 0,
      holdings:
        index === 0
          ? [
              {
                id: bookId(500),
                revision: 1,
                kind: 'physical',
                purchase: 'purchased',
                kindLabel: 'Physical',
                kindLabelLanguage: 'en',
              },
              {
                id: bookId(501),
                revision: 1,
                kind: 'digital',
                purchase: null,
                kindLabel: 'Digital',
                kindLabelLanguage: 'en',
              },
            ]
          : [],
      sessions: index === 0 ? sessions : [],
      holdingsNext: null,
      sessionsNext: null,
    };
  });
  const members = books.slice(0, 8).map((item, index) => ({
    id: bookId(400 + index),
    subjectId: item.subjectId,
    title: item.title,
    type: item.type,
    note: index === 0 ? 'Read before the club meets.' : null,
  }));
  let revision = 1;
  let interrupted: string | undefined;
  const port: ShelfPort = {
    current: () => true,
    can: () => true,
    async load(cursor) {
      const rows = cursor ? books.slice(4, 8) : books.slice(0, 4);
      if (example === 'next')
        return {
          view: 'next',
          books,
          collectionId: bookId(610),
          revision,
          move: true,
          remove: true,
          members: cursor ? members.slice(6) : members.slice(0, 6),
          next: !cursor && members.length > 6 ? 'queue-2' : null,
        };
      return {
        view: 'books',
        books: example === 'empty' ? [] : rows,
        unavailable: 0,
        queueRevision: revision,
        next: !cursor && example !== 'empty' ? 'editions-2' : null,
      };
    },
    async send(change) {
      if (change.idempotencyKey === interrupted) return 'saved';
      if (change.action === 'plan' || change.action === 'clear') {
        const row = books.find((row) => row.subjectId === change.subjectId)!;
        row.state = change.action === 'plan' ? 'planned' : null;
        row.planned = !!row.state;
        row.revision = row.state ? 2 : null;
        row.incarnationId = row.state ? bookId(720) : null;
      } else {
        if (change.revision !== revision) return 'changed';
        revision++;
        if (change.action === 'add') {
          const item = books.find((row) => row.subjectId === change.subjectId)!;
          members.push({
            id: bookId(610 + revision),
            subjectId: item.subjectId,
            type: item.type,
            title: item.title,
            note: null,
          });
        } else {
          const [item] = members.splice(
            members.findIndex((member) => member.id === change.memberId),
            1,
          );
          if (change.action === 'move' && item)
            members.splice(
              change.after === undefined
                ? members.length
                : change.after === null
                  ? 0
                  : members.findIndex((row) => row.id === change.after) + 1,
              0,
              item,
            );
        }
      }
      if (example === 'retry' && !interrupted) {
        interrupted = change.idempotencyKey;
        return 'unknown';
      }
      return 'saved';
    },
  };
  return {
    port,
    prepare: () =>
      prepareBookChoice({
        accountId,
        books: example === 'empty' ? [] : books.slice(0, 8),
        members,
        revision: () => revision,
        append: port.send,
      }),
  };
}

function Fixture({ example }: { example: Example }) {
  const [{ port, prepare }] = useState(() => library(example));
  useEffect(prepare, [prepare]);
  const choice: ShelfChoice =
    example === 'next'
      ? { view: 'next' }
      : example === 'shelf'
        ? { view: 'books' }
        : { view: 'books', subjectId: book.id };
  return (
    <PatternStory path="/library/books" visitor="Signed In" accountId={accountId}>
      <main>
        <ReadingShelf choice={choice} port={port} />
      </main>
    </PatternStory>
  );
}

export const Shelf: StoryObj = { render: () => <Fixture example="shelf" /> };
export const Editions: StoryObj = { render: () => <Fixture example="editions" /> };
export const ReadNext: StoryObj = { render: () => <Fixture example="next" /> };
export const Empty: StoryObj = { render: () => <Fixture example="empty" /> };
export const Retry: StoryObj = { render: () => <Fixture example="retry" /> };
