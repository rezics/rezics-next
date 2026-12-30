import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { storyCover } from '../../../../scripts/storybook/media.ts';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { ZoomInIcon, ZoomOutIcon } from 'lucide-react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Cover } from './cover.tsx';
import { ChoiceField } from '../patterns/choice-field';
import { Textarea } from '../shadcn/textarea.tsx';
import { Checkbox } from '../shadcn/checkbox.tsx';
import { Button } from '../shadcn/button.tsx';
import { dismissed, settled, withSurface } from '../stories/support.tsx';
import { waitForFocus } from '../test/focus.ts';
import { ContentItem } from './content-item.tsx';
import { ShelfList, ShelfListRow } from './shelf-list.tsx';

const title = 'The Star Atlas of Port Meridian';
const bookTitle = 'The Library of Lost Maps';
const onRowSelect = fn();
const meta = {
  title: 'Data Display/Content Item',
  component: ContentItem,
  parameters: {
    padded: false,
    docs: {
      description: {
        component:
          'Reading list with an editable private note, a selectable edition and a reading group entry. Example changes stay on this page.',
      },
    },
  },
  decorators: [withSurface],
} satisfies Meta<typeof ContentItem>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Composed: Story = {
  name: 'Reading list with independent controls',
  args: { title },
  parameters: { controls: { include: ['title'] } },
  render: ({ title }) => <Example title={title} />,
  async play({ canvasElement, args: { title } }) {
    const canvas = within(canvasElement);
    onRowSelect.mockClear();
    const heading = canvas.getByRole('heading', { name: title });
    const primaryLink = canvas.getByRole('link', { name: title });
    await expect(primaryLink).toHaveAttribute('aria-labelledby', heading.id);
    await expect(canvas.getAllByRole('link', { name: title })).toHaveLength(1);
    await expect(canvas.getByRole('heading', { name: 'Friday at the map room' })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'Friday at the map room' })).toBeNull();

    await userEvent.tab();
    await expect(primaryLink).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('status')).toHaveTextContent('Primary destination activated');

    const coverLink = canvas.getByRole('link', { name: title + ' cover artwork' });
    await userEvent.tab();
    await expect(coverLink).toHaveFocus();
    await expect(coverLink.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    await userEvent.click(coverLink);
    await expect(canvas.getByRole('status')).toHaveTextContent('Cover link activated');

    const coverButton = canvas.getByRole('button', { name: 'Enlarge cover' });
    await userEvent.tab();
    await expect(coverButton).toHaveFocus();
    await expect(coverButton).toHaveStyle({ position: 'absolute' });
    await userEvent.click(coverButton);
    await expect(coverButton).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByRole('status')).toHaveTextContent('Cover action activated');

    const followButton = canvas.getByRole('button', { name: 'Follow author' });
    await userEvent.tab();
    await expect(followButton).toHaveFocus();
    await userEvent.click(followButton);
    await expect(canvas.getByRole('status')).toHaveTextContent('Author followed');

    const authorLink = canvas.getByRole('link', { name: 'Iris Park' });
    await userEvent.tab();
    await expect(authorLink).toHaveFocus();
    await userEvent.click(authorLink);
    await expect(canvas.getByRole('status')).toHaveTextContent('Author link activated');

    const noteSummary = canvas.getByText('Private note');
    await userEvent.tab();
    await expect(noteSummary).toHaveFocus();
    // Testing Library does not emulate Enter's native activation of a summary.
    if (import.meta.env.MODE === 'test') {
      const { userEvent: browserUser } = await import('vitest/browser');
      await browserUser.keyboard('{Enter}');
    } else {
      await userEvent.click(noteSummary);
    }
    await expect(canvas.getByRole('textbox', { name: 'Personal note' })).toHaveValue(
      'The lighthouse is missing from the oldest map.',
    );

    const pinCheckbox = canvas.getByRole('checkbox', { name: 'Pin note' });
    await userEvent.tab();
    await expect(pinCheckbox).toHaveFocus();
    await userEvent.click(pinCheckbox);
    await expect(pinCheckbox).toBeChecked();

    const chapter = canvas.getByRole('combobox', { name: 'Chapter' });
    await userEvent.tab();
    await expect(chapter).toHaveFocus();
    await userEvent.click(chapter);
    await userEvent.click(await screen.findByRole('option', { name: 'Chapter 3' }));
    await waitFor(() => expect(chapter).toHaveFocus());
    await expect(chapter).toHaveTextContent('Chapter 3');

    const personalNote = canvas.getByRole('textbox', { name: 'Personal note' });
    await userEvent.tab();
    await expect(personalNote).toHaveFocus();
    await userEvent.clear(personalNote);
    await userEvent.type(personalNote, 'Check the first edition.');

    const saveNoteButton = canvas.getByRole('button', { name: 'Save note' });
    await userEvent.tab();
    await expect(saveNoteButton).toHaveFocus();
    await userEvent.click(saveNoteButton);
    await expect(canvas.getByRole('status')).toHaveTextContent('Note saved');
    await expect(personalNote).toHaveValue('Check the first edition.');

    const sourceLink = canvas.getByRole('link', { name: 'Open note source' });
    await userEvent.tab();
    await expect(sourceLink).toHaveFocus();
    await userEvent.click(sourceLink);
    await expect(canvas.getByRole('status')).toHaveTextContent('Note source activated');
    await userEvent.click(noteSummary);
    await userEvent.click(coverButton);

    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(canvas.getByRole('status')).toHaveTextContent('Saved');

    await userEvent.click(canvas.getByRole('link', { name: bookTitle }));
    await expect(canvas.getByRole('checkbox', { name: 'Select book' })).toBeChecked();
    await expect(onRowSelect).toHaveBeenCalledTimes(1);
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Select book' }));
    await expect(canvas.getByRole('checkbox', { name: 'Select book' })).not.toBeChecked();
    await expect(onRowSelect).toHaveBeenCalledTimes(2);
    const editionNote = canvas.getByText('Edition details');
    await userEvent.click(editionNote);
    await expect(canvas.getByRole('combobox', { name: 'Edition language' })).toBeVisible();
    await userEvent.click(canvas.getByRole('combobox', { name: 'Edition language' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Japanese' }));
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    await userEvent.click(canvas.getByText('Illustrated'));
    await expect(canvas.getByRole('checkbox', { name: 'Illustrated' })).toBeChecked();
    await expect(onRowSelect).toHaveBeenCalledTimes(2);
    await expect(canvas.getByRole('checkbox', { name: 'Select book' })).not.toBeChecked();
    const statusTrigger = canvas.getByRole('button', { name: 'Reading' });
    await userEvent.click(statusTrigger);
    const isSheet = matchMedia('(max-width: 767px), (pointer: coarse)').matches;
    const panel = await settled(await screen.findByRole(isSheet ? 'dialog' : 'menu'));
    await expect(within(panel).getByRole(isSheet ? 'radio' : 'menuitemradio', { name: 'Completed' })).toBeVisible();
    await waitForFocus(panel);
    await userEvent.keyboard('{Escape}');
    await dismissed(panel);
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Reading' })).toHaveFocus());
  },
};

function Example({ title }: { title: string }) {
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  const [following, setFollowing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [status, setStatus] = useState('reading');
  const [note, setNote] = useState('The lighthouse is missing from the oldest map.');
  const [draft, setDraft] = useState(note);
  const subject = { id: 'book', title: bookTitle, types: ['schema:Book'] };

  return (
    <div className="mx-auto max-w-3xl px-2 sm:px-6 py-4">
      <ShelfList>
        <ContentItem
          forceOverlay
          href="/works/stars"
          title={title}
          titleLang="en"
          onClick={(event) => {
            if ((event.target as Element).closest('[data-slot="list-row-link"]')) {
              event.preventDefault();
              setMessage('Primary destination activated');
            }
          }}
          visual={
            <div className={enlarged ? 'relative w-24 sm:w-36' : 'relative w-16 sm:w-24'}>
              <a
                className="block"
                href="#cover"
                aria-label={title + ' cover artwork'}
                onClick={(event) => {
                  event.preventDefault();
                  setMessage('Cover link activated');
                }}
              >
                <Cover
                  size="fill"
                  decorative
                  subject={{ id: 'stars', title, types: ['schema:Book'] }}
                  {...storyCover('fireworks')}
                />
              </a>
              <Button
                type="button"
                variant="secondary"
                size="icon-sm"
                aria-pressed={enlarged}
                aria-label="Enlarge cover"
                className="ui-touch-target absolute right-0 -bottom-4"
                onClick={() => {
                  setEnlarged(!enlarged);
                  setMessage('Cover action activated');
                }}
              >
                {enlarged ? <ZoomOutIcon aria-hidden /> : <ZoomInIcon aria-hidden />}
              </Button>
            </div>
          }
          context={
            <span>
              Chapter 3 of 12{' '}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ui-control-sm"
                aria-label={following ? 'Following Iris Park' : 'Follow author'}
                aria-pressed={following}
                onClick={() => {
                  setFollowing(!following);
                  setMessage(following ? 'Author unfollowed' : 'Author followed');
                }}
              >
                {following ? 'Following' : 'Follow'}
              </Button>
            </span>
          }
          metadata={
            <span>
              By{' '}
              <a
                href="#author"
                onClick={(event) => {
                  event.preventDefault();
                  setMessage('Author link activated');
                }}
              >
                Iris Park
              </a>
            </span>
          }
          preview={
            <div className="space-y-2">
              <p>Every map of the port shows a different sky.</p>
              <details>
                <NativeDisclosureSummary className="cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                  Private note
                </NativeDisclosureSummary>

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label className="flex min-h-11 items-center gap-2">
                    <Checkbox aria-label="Pin note" /> Pin note
                  </label>
                  <ChoiceField
                    aria-label="Chapter"
                    defaultValue="2"
                    items={['1', '2', '3'].map((number) => ({ value: number, label: `Chapter ${number}` }))}
                  />
                  <Textarea
                    aria-label="Personal note"
                    value={draft}
                    onChange={(event) => {
                      setDraft(event.target.value);
                      setMessage('');
                    }}
                  />
                  <Button
                    type="button"
                    className="ui-control"
                    onClick={() => {
                      setNote(draft);
                      setMessage('Note saved');
                    }}
                  >
                    {note === draft && message === 'Note saved' ? 'Saved' : 'Save note'}
                  </Button>
                  <a
                    className="ui-touch-target"
                    href="#note-source"
                    onClick={(event) => {
                      event.preventDefault();
                      setMessage('Note source activated');
                    }}
                  >
                    Open note source
                  </a>
                </div>
              </details>
            </div>
          }
          actions={
            <Button
              variant="outline"
              size="sm"
              className="ui-control-sm"
              aria-pressed={saved}
              onClick={() => {
                setSaved(!saved);
                setMessage(saved ? 'Removed' : 'Saved');
              }}
            >
              {saved ? 'Saved' : 'Save'}
            </Button>
          }
        />
        <ShelfListRow
          href="/works/book"
          cover={{ subject, ...storyCover('road') }}
          title={bookTitle}
          meta={
            <>
              <span>Rin Mori · Paperback</span>
              <details className="basis-full">
                <NativeDisclosureSummary>Edition details</NativeDisclosureSummary>
                <div className="flex min-w-0 flex-wrap items-center gap-2 mt-1">
                  <ChoiceField
                    aria-label="Edition language"
                    items={[
                      { value: 'en', label: 'English' },
                      { value: 'ja', label: 'Japanese' },
                    ]}
                  />
                  <label className="flex min-h-11 items-center gap-2">
                    <Checkbox /> Illustrated
                  </label>
                </div>
              </details>
            </>
          }
          status={status === 'reading' ? 'Reading' : 'Completed'}
          statusMenuEntries={[
            {
              type: 'radio',
              label: 'Status',
              value: status,
              options: [
                { value: 'reading', label: 'Reading' },
                { value: 'completed', label: 'Completed' },
              ],
              onValueChange: setStatus,
            },
          ]}
          progress={status === 'reading' ? { value: null, label: 'No position yet' } : { value: 1, label: 'Finished' }}
          labels={{ select: 'Select book', menu: 'More actions' }}
          selectable
          selected={selected}
          onSelectedChange={setSelected}
          onSelect={onRowSelect}
        />
        <ContentItem title="Friday at the map room" headingLevel={3} context="Reading group · 7 pm" />
      </ShelfList>
      <p className="sr-only" role="status">
        {message}
      </p>
    </div>
  );
}
