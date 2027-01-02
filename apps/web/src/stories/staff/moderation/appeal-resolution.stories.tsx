import { useRef, useState } from 'react';
import { useSession } from '../../../session/query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { AppealResolution, type ResolveAppeal } from '../../../moderation/appeal-resolution';
import { m } from '../../../paraglide/messages.js';
import { PatternStory } from '../../page';

const meta = {
  title: 'Staff/Moderation/Appeal Resolution',
  id: 'patterns-appeal-resolution',
  component: AppealResolution,
  tags: ['autodocs'],
  args: { appealId: '0192f3a0-6c1e-7b2a-9d4e-000000000001', mayResolve: true },
  decorators: [
    (Story) => (
      <PatternStory visitor="Signed In">
        <div className="w-full max-w-3xl p-4">
          <Story />
        </div>
      </PatternStory>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'One private form freezes its statement, outcome and command UUID before sending. A lost response shows the original choice and statement. Only that request can be retried. In Review, enter a statement and choose either outcome to simulate a lost response. Inspect Unconfirmed Reversal with a long reference at 375px and Unconfirmed Uphold in Traditional Chinese at 320px. Viewer/session, appeal or admission loss retires the view and fences late results. Confirmed outcomes survive unrelated refresh failures. An exact review checks a conflict once and shows the independent outcome in Workbench / Independently Resolved Appeal. This standalone form has no parent reader. Review these same states using phone390/desktop1280, locale and theme globals.',
      },
    },
  },
} satisfies Meta<typeof AppealResolution>;
export default meta;
type Story = StoryObj<typeof meta>;

const success: ResolveAppeal = async ({ outcome, statement }) => ({ state: 'resolved', outcome, statement });
const statement = 'Independent review of the original decision.';
const reversalStatement = `The reported passage was quoted for comparison. Source reference: ${'A'.repeat(120)}

The next paragraph explains why the author disagrees. In context the quotation does not endorse the claim. I have reviewed the original wording and the surrounding discussion.`;

async function enterStatement(canvasElement: HTMLElement, text = statement) {
  const view = within(canvasElement);
  await userEvent.click(await view.findByRole('textbox'));
  await userEvent.paste(text);
  return view;
}

export const Review: Story = {
  render: () => <RetryExample />,
};

export const Upheld: Story = {
  args: { onResolve: success },
  play: async ({ canvasElement }) => {
    const view = await enterStatement(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.moderation_appeal_uphold_action() }));
    await expect(await view.findByRole('status')).toHaveTextContent(m.moderation_appeal_upheld());
    await expect(view.getByRole('status')).toHaveTextContent(statement);
    await expect(view.queryByRole('textbox')).toBeNull();
  },
};
export const Reversed: Story = {
  args: { onResolve: success },
  play: async ({ canvasElement }) => {
    const view = await enterStatement(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.moderation_appeal_reverse_action() }));
    await expect(await view.findByRole('status')).toHaveTextContent(m.moderation_appeal_reversed());
    await expect(view.getByRole('status')).toHaveTextContent(statement);
  },
};

function RetryExample({ losses = 1 }: { losses?: number }) {
  const [resolve] = useState((): ResolveAppeal => {
    let committed: Parameters<ResolveAppeal>[0] | undefined;
    let attempts = 0;
    return async (command) => {
      if (committed) await expect(command).toBe(committed);
      else committed = command;
      if (++attempts <= losses) throw new Error('Response lost after commit');
      return { state: 'resolved', outcome: command.outcome, statement: command.statement };
    };
  });
  const session = useSession();
  if (session.state !== 'signed-in' || !session.subject || !session.csrfToken) return null;
  return <AppealResolution appealId="0192f3a0-6c1e-7b2a-9d4e-000000000001" mayResolve onResolve={resolve} />;
}

export const UnconfirmedReversal: Story = {
  render: () => <RetryExample />,
  play: async ({ canvasElement }) => {
    const view = await enterStatement(canvasElement, reversalStatement);
    await userEvent.click(view.getByRole('button', { name: m.moderation_appeal_reverse_action() }));
    await view.findByRole('alert');
  },
};

export const UnconfirmedUphold: Story = {
  render: () => <RetryExample />,
  play: async ({ canvasElement }) => {
    const view = await enterStatement(canvasElement, 'The restriction still applies.');
    await userEvent.click(view.getByRole('button', { name: m.moderation_appeal_uphold_action() }));
    await view.findByRole('alert');
  },
};

export const LostResponseRetry: Story = {
  tags: ['!dev'],
  render: () => <RetryExample losses={2} />,
  play: async ({ canvasElement }) => {
    const view = await enterStatement(canvasElement, `  ${statement}  `);
    const action = m.moderation_appeal_reverse_action();
    await userEvent.tab();
    await userEvent.tab();
    await expect(view.getByRole('button', { name: action })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    for (let attempt = 0; attempt < 2; attempt++) {
      const recovery = await view.findByRole('alert');
      const heading = within(recovery).getByRole('heading');
      await expect(heading).toHaveFocus();
      await expect(heading.textContent).toContain(m.moderation_appeal_intent_choice({ action }));
      await expect(heading).toHaveTextContent(m.moderation_appeal_intent_unconfirmed());
      await expect(view.queryByRole('textbox')).toBeNull();
      await expect(view.getByRole('definition').textContent).toBe(statement);
      await userEvent.tab();
      const retry = view.getByRole('button');
      await expect(retry).toHaveAccessibleName(m.moderation_appeal_intent_retry({ action }));
      await expect(retry).toHaveFocus();
      await userEvent.keyboard('{Enter}');
    }
    const receipt = await view.findByRole('status');
    await expect(receipt).toHaveTextContent(m.moderation_appeal_reversed());
    await expect(receipt).toHaveFocus();
  },
};
export const Pending: Story = {
  args: { onResolve: () => new Promise(() => {}) },
  play: async ({ canvasElement }) => {
    const view = await enterStatement(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.moderation_appeal_uphold_action() }));
    await expect(await view.findByRole('status')).toHaveTextContent(m.moderation_queue_pending());
    await expect(view.queryByRole('button')).toBeNull();
  },
};
export const Forbidden: Story = {
  args: { onResolve: async () => ({ state: 'forbidden' }) },
  play: async ({ canvasElement }) => {
    const view = await enterStatement(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.moderation_appeal_uphold_action() }));
    await expect(await view.findByRole('alert')).toHaveTextContent(m.moderation_appeal_intent_forbidden_recovery());
    await expect(view.queryByRole('button')).toBeNull();
    await expect(view.queryByRole('status')).toBeNull();
  },
};
export const Conflict: Story = {
  args: { onResolve: async () => ({ state: 'conflict' }) },
  play: async ({ canvasElement }) => {
    const view = await enterStatement(canvasElement);
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    const alert = await view.findByRole('alert');
    await expect(alert).toHaveTextContent(m.moderation_appeal_intent_conflict_recovery());
    await expect(within(alert).getByRole('heading')).toHaveFocus();
    await expect(view.queryByRole('button')).toBeNull();
    await expect(view.queryByRole('status')).toBeNull();
  },
};
export const ReadOnly: Story = { args: { mayResolve: false } };

function RetirementExample() {
  const current = useRef(true);
  return (
    <AppealResolution
      appealId="0192f3a0-6c1e-7b2a-9d4e-000000000001"
      mayResolve
      isCurrent={() => current.current}
      onResolve={async () => {
        current.current = false;
        return { state: 'resolved', outcome: 'reverse', statement: 'Late private statement' };
      }}
    />
  );
}
export const Retired: Story = {
  render: () => <RetirementExample />,
  play: async ({ canvasElement }) => {
    const view = await enterStatement(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.moderation_appeal_reverse_action() }));
    await expect(await view.findByRole('alert')).toHaveTextContent(m.moderation_appeal_intent_retired());
    await expect(view.queryByRole('textbox')).toBeNull();
    await expect(view.queryByRole('button')).toBeNull();
    await expect(view.queryByRole('status')).toBeNull();
  },
};
