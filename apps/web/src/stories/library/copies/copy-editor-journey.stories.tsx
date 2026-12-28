import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { subjectOf } from '../../../library/subject-summary';
import { CopyForm } from '../../../library/copies-page';
import type { CopyItem } from '../../../library/copies-read';
import recording from '../../../kernel/recorded/library-copies.json';
import { setCopyKindsStory } from '../../../kernel/fake/copies-kinds';
import { m } from '../../../paraglide/messages.js';
import { pairedCopies, preparePairedCopies } from '../../../kernel/fake/copies-editor';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { PageStory, PatternStory, pagePaths } from '../../page';
import { Button } from '@rezics/ui/shadcn/button';

// Constructed editor fixtures use the real form and fake command transport, not native acceptance evidence.
const meta = {
  title: 'Library/Copies/Copy Editor Journey',
  id: 'patterns-library-copy-editor-journey',
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone320: { name: 'Phone 320', styles: { width: '320px', height: '568px' }, type: 'mobile' },
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' }, type: 'mobile' },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' }, type: 'desktop' },
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const original = recording.copies[0]!;
function inventory(mode: Parameters<typeof preparePairedCopies>[0]) {
  return () => {
    const release = prepareStoryServerRequests();
    const reset = preparePairedCopies(mode);
    return () => {
      reset();
      release();
    };
  };
}
const pair = inventory('pair');
const interrupted = inventory('interrupted');
const purchaseConflict = inventory('purchase-conflict');
const pending = inventory('pending');
export const PendingSave: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={pagePaths['library-copies'] + '?subjectId=' + original.subjectId}
      prepareFixture={pending}
    />
  ),
};
const later = inventory('later');
function Inventory({ recovery = false }: { recovery?: boolean }) {
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={pagePaths['library-copies'] + '?subjectId=' + original.subjectId}
      prepareFixture={recovery ? interrupted : pair}
    />
  );
}
// Keep the drawn address on the actual inventory. Form-only probes stay interaction stories.
export const Inline: Story = { name: 'Two copies, one on loan', render: () => <Inventory /> };
export const PurchaseConflict: Story = {
  name: 'Purchase answer changed during an edit',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={pagePaths['library-copies'] + '?subjectId=' + original.subjectId}
      prepareFixture={purchaseConflict}
    />
  ),
};
export const NextLoanWindow: Story = {
  name: 'Loan found after the first 100',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={pagePaths['library-copies'] + '?subjectId=' + original.subjectId}
      prepareFixture={later}
    />
  ),
};
export const Interrupted: Story = {
  name: 'Unavailable loans and interrupted save',
  render: () => <Inventory recovery />,
};

const profile = {
  kinds: [
    {
      id: 'print',
      label: 'Print',
      statuses: [
        { id: 'shelf', label: 'On shelf' },
        { id: 'loan', label: 'On loan' },
      ],
    },
    { id: 'digital', label: 'Digital', statuses: [{ id: 'available', label: 'Available' }] },
  ],
};
const fixture: CopyItem = {
  ...original,
  kind: 'print',
  status: 'shelf',
  kindLabel: 'Print at acceptance',
  statusLabel: 'Kept at acceptance',
  meaning: 'known',
  statusEditing: { state: 'unsupported' },
  subject: subjectOf(original.subject),
  idempotencyKey: '0192f3a0-6c1e-7b2a-9d4e-000000000001',
};
const action = 'h-auto min-h-6 max-w-full whitespace-normal [overflow-wrap:anywhere]';
function Editor({ inline }: { inline: boolean }) {
  const [copy, setCopy] = useState<CopyItem | null>(() => {
    setCopyKindsStory();
    return fixture;
  });
  const [mode, setMode] = useState<'add' | 'edit' | null>(null);
  const [outcome, setOutcome] = useState('');
  const [key, setKey] = useState<string>(() => crypto.randomUUID());
  return (
    <div className="min-w-0 max-w-lg space-y-4 p-4">
      <h1 className="text-xl font-semibold">{original.subject.label}</h1>
      {copy ? (
        <div className="space-y-1">
          <p>{copy.location}</p>
          <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{copy.note}</p>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="outline" size="sm" className={action} onClick={() => setMode('add')}>
          {m.library_copy_add()}
        </Button>
        {copy ? (
          <Button type="button" variant="outline" size="sm" className={action} onClick={() => setMode('edit')}>
            {m.library_copy_edit()}
          </Button>
        ) : null}
      </div>
      <p role="status">{outcome}</p>
      {mode ? (
        <CopyForm
          key={mode}
          inline={inline}
          {...(mode === 'edit' && copy ? { copy } : { profile })}
          subjectId={original.subjectId}
          selectedSubject={fixture.subject}
          addKey={key}
          onKey={setKey}
          onClose={() => setMode(null)}
          onCreated={(next) => {
            setCopy(next);
            setOutcome('Created');
          }}
          onSaved={(next) => {
            setCopy(next);
            setOutcome('Saved');
          }}
          onRemoved={() => {
            setCopy(null);
            setOutcome('Deleted');
          }}
        />
      ) : null}
    </div>
  );
}
const render = (inline: boolean) => (
  <PatternStory visitor="Signed In" path={pagePaths['library-copies']}>
    <Editor inline={inline} />
  </PatternStory>
);
function geometry(form: HTMLElement) {
  expect(form.scrollWidth).toBeLessThanOrEqual(form.clientWidth + 1);
  const touch = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
  for (const element of form.querySelectorAll<HTMLElement>('button, input:not([type=hidden]), select')) {
    if (!element.getClientRects().length || element.matches('input[aria-hidden=true][tabindex="-1"]')) continue;
    // The input group owns the compound target. Hidden selection proxies have no interactive surface.
    const target = element.matches('[data-slot=input-group-control]')
      ? element.closest('[data-slot=input-group]')!
      : element;
    const size = touch ? 44 : target.classList.contains('ui-control-sm') ? 32 : 36;
    expect(target.getBoundingClientRect().height).toBeGreaterThanOrEqual(size);
    expect(target.getBoundingClientRect().width).toBeGreaterThanOrEqual(size);
    expect(element.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    expect(element.getBoundingClientRect().left).toBeGreaterThanOrEqual(0);
  }
}
async function disclose(form: HTMLElement) {
  const canvas = within(form);
  const more = canvas.getByRole('button', { name: m.library_copy_more() });
  more.focus();
  await userEvent.keyboard('{Enter}');
  const panel = form.ownerDocument.getElementById(more.getAttribute('aria-controls')!)!;
  expect(panel).toBeVisible();
  expect(more).toHaveAttribute('aria-expanded', 'true');
  geometry(form);
  return canvas;
}
async function journey(canvasElement: HTMLElement) {
  const page = within(canvasElement);
  const body = within(canvasElement.ownerDocument.body);
  await userEvent.click(page.getByRole('button', { name: m.library_copy_add() }));
  const add = await body.findByRole('form', { name: m.library_copy_add() });
  const adding = await disclose(add);
  await userEvent.type(adding.getByLabelText(m.library_copy_location()), '  Study 📚  ');
  await userEvent.type(adding.getByLabelText(m.library_copy_note()), 'Exact note with spaces  ');
  expect(adding.getByRole('button', { name: m.library_copy_acquired() })).toHaveAttribute('aria-haspopup', 'dialog');
  await userEvent.click(adding.getByRole('button', { name: m.library_copy_less() }));
  await userEvent.click(adding.getByRole('button', { name: m.library_copy_more() }));
  expect(adding.getByLabelText(m.library_copy_location())).toHaveValue('  Study 📚  ');
  adding.getByRole('button', { name: m.library_copy_add_submit() }).focus();
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(page.getByRole('status')).toHaveTextContent('Created'));
  await waitFor(() => expect(body.queryByRole('form')).not.toBeInTheDocument());
  await userEvent.click(page.getByRole('button', { name: m.library_copy_edit() }));
  const edit = await body.findByRole('form', { name: m.library_copy_edit() });
  const editing = await disclose(edit);
  expect(editing.getByLabelText(m.library_copy_note())).toHaveValue('Exact note with spaces  ');
  await userEvent.type(editing.getByLabelText(m.library_copy_note()), 'updated');
  editing.getByRole('button', { name: m.library_copy_save() }).focus();
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(page.getByRole('status')).toHaveTextContent('Saved'));
  await waitFor(() => expect(body.queryByRole('form')).not.toBeInTheDocument());
  await userEvent.click(page.getByRole('button', { name: m.library_copy_edit() }));
  const deleting = await body.findByRole('form', { name: m.library_copy_edit() });
  const del = within(deleting).getByRole('button', { name: m.library_copy_delete() });
  del.focus();
  await userEvent.keyboard(' ');
  let confirmation = await body.findByRole('alertdialog', { name: m.library_copy_delete_question() });
  expect(within(confirmation).getByRole('button', { name: m.library_copy_cancel() })).toHaveFocus();
  geometry(deleting);
  await userEvent.keyboard('{Escape}');
  expect(body.queryByRole('alertdialog')).not.toBeInTheDocument();
  expect(del).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  confirmation = await body.findByRole('alertdialog', { name: m.library_copy_delete_question() });
  await userEvent.tab();
  expect(within(confirmation).getByRole('button', { name: m.library_copy_delete_confirm() })).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(page.getByRole('status')).toHaveTextContent('Deleted'));
  await waitFor(() => expect(body.queryByRole('form')).not.toBeInTheDocument());
}
export const InlineForm: Story = {
  tags: ['interaction'],
  render: () => render(true),
  play: ({ canvasElement }) => journey(canvasElement),
};
export const SheetOrDialog: Story = {
  tags: ['interaction'],
  render: () => render(false),
  play: ({ canvasElement }) => journey(canvasElement),
};
export const HistoricalClose: Story = {
  tags: ['interaction'],
  render: () => render(false),
  async play({ canvasElement }) {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(within(canvasElement).getByRole('button', { name: m.library_copy_edit() }));
    const form = await body.findByRole('form', { name: m.library_copy_edit() });
    expect(within(form).getByText('Print at acceptance')).toBeVisible();
    expect(within(form).getByText('Kept at acceptance')).toBeVisible();
    expect(within(form).queryByRole('combobox', { name: m.library_copy_new_status() })).not.toBeInTheDocument();
    await disclose(form);
    const dialog = form.closest('[role=dialog]')!;
    for (const control of dialog.querySelectorAll<HTMLElement>('[data-slot=dialog-close], [data-slot=drawer-close]')) {
      expect(control.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      expect(control.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    }
    within(dialog as HTMLElement)
      .getByRole('button', { name: m.library_copy_cancel() })
      .focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(body.queryByRole('form')).not.toBeInTheDocument());
  },
};

async function editPaperback(canvasElement: HTMLElement) {
  const body = within(canvasElement.ownerDocument.body);
  const [first, second] = pairedCopies;
  const row = (id: string) => canvasElement.querySelector<HTMLElement>('[data-copy-row="' + id + '"]')!;
  await waitFor(() => expect(row(second.id)).toHaveTextContent(m.library_loans_overdue()), { timeout: 15_000 });
  expect(row(first.id)).toHaveTextContent(m.library_copy_no_loan());
  const trigger = () => within(row(second.id)).getByRole('button', { name: m.library_copy_more_actions() });
  await userEvent.click(trigger());
  const sheet = window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches;
  const menu = await body.findByRole(sheet ? 'dialog' : 'menu', { name: m.library_copy_more_actions() });
  await userEvent.click(within(menu).getByRole(sheet ? 'button' : 'menuitem', { name: m.library_copy_edit() }));
  const location = await body.findByRole('textbox', { name: m.library_copy_location() });
  expect(location).toHaveValue(second.location);
  const form = within(body.getByRole('form', { name: m.library_copy_edit() }));
  expect(form.getByRole('button', { name: m.library_copy_delete() })).toBeDisabled();
  await userEvent.clear(location);
  await userEvent.type(location, 'Archive · shelf 8');
  return { body, row, trigger, location, form };
}

export const ReturnWithDraft: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <Inventory />,
  async play({ canvasElement }) {
    const { body, trigger, location, row } = await editPaperback(canvasElement);
    const paperback = pairedCopies[1];
    const scope = m.library_copy_loan_scope();
    const inspect = await body.findByRole('button', { name: m.library_loans_inspect() });
    await userEvent.click(inspect);
    const review = await body.findByRole('heading', { name: m.library_loans_inspect() });
    await expect(review).toHaveAccessibleDescription(scope);
    await userEvent.click(body.getByRole('button', { name: m.library_loans_return() }));
    const confirm = await body.findByRole('button', { name: m.library_loans_return() });
    await expect(confirm).toHaveAccessibleDescription(scope);
    await expect(confirm.closest('form')).toHaveTextContent(paperback.location);
    confirm.focus();
    await userEvent.keyboard('{Enter}');
    await body.findByText(m.library_loans_receipt());
    await userEvent.click(body.getByRole('button', { name: m.library_loans_refresh() }));
    await body.findByText(m.library_loans_no_open_copy());
    await userEvent.click(body.getByRole('button', { name: m.library_copy_loan_back() }));
    await expect(body.getByRole('button', { name: m.library_loans_inspect() })).toHaveFocus();
    await expect(location).toHaveValue('Archive · shelf 8');
    await userEvent.click(body.getByRole('button', { name: m.library_copy_loan_cancel_edit() }));
    const prompt = await body.findByRole('alertdialog');
    await expect(prompt).toHaveAccessibleDescription(scope);
    await waitFor(() =>
      expect(within(prompt).getByRole('button', { name: m.library_copy_draft_navigation_stay() })).toHaveFocus(),
    );
    await userEvent.click(within(prompt).getByRole('button', { name: m.library_copy_draft_navigation_discard() }));
    await waitFor(() => expect(trigger()).toHaveFocus());
    await waitFor(() => expect(row(paperback.id)).toHaveTextContent(m.library_copy_no_loan()));
    await expect(row(paperback.id)).toHaveTextContent(paperback.location);
  },
};

export const RecoverSecondCopy: Story = {
  tags: ['interaction'],
  render: () => <Inventory recovery />,
  async play({ canvasElement }) {
    const [first, second] = pairedCopies;
    await userEvent.click(await within(canvasElement).findByRole('button', { name: m.library_loans_refresh() }));
    const { row, trigger, form } = await editPaperback(canvasElement);
    await userEvent.click(form.getByRole('button', { name: m.library_copy_save() }));
    await userEvent.click(await form.findByRole('button', { name: m.library_copy_editor_retry_save() }));
    await waitFor(() => expect(trigger()).toHaveFocus());
    expect(row(second.id)).toHaveTextContent('Archive · shelf 8');
    expect(row(first.id)).toHaveTextContent(first.location);
  },
};
