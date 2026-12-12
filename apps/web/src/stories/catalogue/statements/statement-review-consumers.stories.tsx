import { useId, useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { LiteraryCreateReview } from '../../../features/catalogue/literary-create-review-view';
import type { LiteraryItem } from '../../../features/catalogue/literary-profile';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';

const evidenceUrl = 'https://example.org/identical-looking-evidence-with-a-long-path/retained-in-its-original-group';

function EvidenceReturn({ revised = false }: { revised?: boolean }) {
  const locale = getLocale();
  const o = { locale: locale as never };
  const field = useRef<HTMLInputElement>(null);
  const fieldId = useId();
  const review = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [value, setValue] = useState(
    revised ? 'https://example.org/revised-proposal' : 'https://example.org/original-proposal',
  );
  const item: LiteraryItem = {
    type: 'schema:Book',
    labels: {},
    statements: {
      'schema:url': [
        {
          property: { id: 'schema:url' },
          value: { type: 'value', content: value },
          rank: 'preferred',
          qualifiers: [{ property: { id: 'schema:name' }, value: { type: 'value', content: 'Original bibliography' } }],
          references: [
            {
              parts: [
                {
                  property: { id: 'schema:url' },
                  value: { type: 'value', content: evidenceUrl },
                },
                {
                  property: { id: 'schema:name' },
                  value: { type: 'value', content: { language: 'en', text: evidenceUrl } },
                },
              ],
            },
            { parts: [] },
            { parts: [{ property: { id: 'schema:name' }, value: { type: 'somevalue' } }] },
          ],
        },
      ],
    },
  };
  return (
    <article ref={review} className="mx-auto min-w-0 max-w-3xl space-y-6 p-4">
      <LiteraryCreateReview
        item={item}
        release={bundledRelease}
        locale={locale}
        stale={false}
        factId={() => fieldId}
        onJump={() => {
          const active = review.current?.ownerDocument.activeElement;
          opener.current = active instanceof HTMLButtonElement && review.current?.contains(active) ? active : null;
          field.current?.focus();
        }}
      />
      <div className="min-w-0 space-y-3 border-t border-border pt-4">
        <label htmlFor={fieldId}>{m.correction_url({}, o)}</label>
        <Input
          ref={field}
          id={fieldId}
          type="url"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          className="whitespace-normal h-auto min-h-7"
          onClick={() => {
            const target = opener.current ?? review.current?.querySelector<HTMLAnchorElement>('ol a[href]');
            if (target && review.current?.contains(target)) target.focus();
          }}
        >
          {m.literary_review_title({}, o)}
        </Button>
      </div>
    </article>
  );
}

const meta = {
  title: 'Catalogue/Statements/Statement Review Consumers',
  id: 'pages-catalogue-statement-review-consumers',
  component: EvidenceReturn,
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
      },
    },
  },
} satisfies Meta<typeof EvidenceReturn>;
export default meta;
type Story = StoryObj<typeof meta>;
export const ReferenceMeaningAndFieldReturn: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = m.correction_references({}, { locale: getLocale() });
    const citation = within(canvas.getByRole('list', { name: `${title} 1` }));
    const link = citation.getByRole('link', { name: evidenceUrl });
    await expect(link).toHaveAttribute('href', evidenceUrl);
    await expect(citation.getAllByText(evidenceUrl)).toHaveLength(2);
    link.focus();
    await userEvent.tab();
    const edit = canvasElement.ownerDocument.activeElement;
    await expect(edit).toHaveRole('button');
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('textbox')).toHaveFocus();
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    await expect(edit).toHaveFocus();
    await userEvent.tab({ shift: true });
    await expect(link).toHaveFocus();
  },
};
export const RevisedProposal: Story = { args: { revised: true } };
