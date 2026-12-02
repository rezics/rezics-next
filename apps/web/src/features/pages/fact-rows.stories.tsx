import type { Meta, StoryObj } from '@storybook/react-vite';
import { useId } from 'react';
import { expect, within } from 'storybook/test';
import { getLocale } from '../../paraglide/runtime.js';
import { subjectHref, subjectViewHref } from '../../subject/subject-href';
import { FactRow, FactRows, FactValue } from './fact-rows';
import { OverviewSection } from './overview-section';

const subject = { id: '00000000-0000-4000-8000-00000000d451', label: 'The Tideglass Signal' };
const companies = [
  { id: '00000000-0000-4000-8000-00000000d452', label: 'Fen Lantern Pictures', role: 'Lead production' },
  { id: '00000000-0000-4000-8000-00000000d453', label: 'Brackencairn Workshop', role: 'Animation production' },
];
const alternateTitle =
  'A Field Guide to the Second Signal That Travels from the Tideglass Observatory to the Last Unlit House on the Coast';

function FilmFacts({ sparse = false }: { sparse?: boolean }) {
  const heading = useId();
  const locale = getLocale();
  const details = subjectViewHref(subject, locale, 'details');
  const credits = subjectViewHref(subject, locale, 'credits');
  return (
    <OverviewSection headingId={heading} title="Details" className="max-w-2xl">
      <FactRows>
        {!sparse && (
          <>
            <FactRow label="Release date" href={details}>
              <FactValue>November 14, 2025</FactValue>
            </FactRow>
            <FactRow label="Official site">
              <FactValue>
                <a href="https://tideglass.example/film" className="text-primary">
                  tideglass.example/film
                </a>
              </FactValue>
            </FactRow>
          </>
        )}
        <FactRow label="Languages">
          <FactValue>English</FactValue>
          {!sparse && <FactValue>Welsh</FactValue>}
        </FactRow>
        {!sparse && (
          <>
            <FactRow label="Also known as" href={details}>
              <FactValue>{alternateTitle}</FactValue>
            </FactRow>
            <FactRow label="Production companies" href={credits}>
              {companies.map((company) => (
                <FactValue key={company.id}>
                  <a href={subjectHref(company, locale).href} className="text-primary">
                    {company.label}
                  </a>{' '}
                  <span className="text-muted-foreground">· {company.role}</span>
                </FactValue>
              ))}
            </FactRow>
          </>
        )}
      </FactRows>
    </OverviewSection>
  );
}

const meta = {
  title: 'Subjects/Subject Page/Fact Rows',
  component: FilmFacts,
} satisfies Meta<typeof FilmFacts>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const details = within(within(canvasElement).getByRole('region', { name: 'Details' }));
    const release = details.getByRole('link', { name: 'Release date' });
    const companies = details.getByRole('link', { name: 'Production companies' });
    const studio = details.getByRole('link', { name: 'Fen Lantern Pictures' });
    const animation = details.getByRole('link', { name: 'Brackencairn Workshop' });
    const chevron = companies.querySelector('[data-slot="fact-row-chevron"]')!;
    const linkAtCenter = (element: Element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return element.ownerDocument.elementFromPoint(left + width / 2, top + height / 2)?.closest('a');
    };

    await expect(linkAtCenter(details.getByText('November 14, 2025'))).toBe(release);
    await expect(linkAtCenter(chevron)).toBe(companies);
    await expect(linkAtCenter(studio)).toBe(studio);
    await expect(linkAtCenter(animation)).toBe(animation);
    await expect(linkAtCenter(details.getByText('Welsh'))).toBeNull();
    const name = details.getByText(alternateTitle);
    await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
    await expect(details.getAllByRole('link')).toHaveLength(6);
    await expect(details.queryByText(/Country of origin|Filming locations/i)).toBeNull();
  },
};

export const Sparse: Story = {
  args: { sparse: true },
  play: async ({ canvasElement }) => {
    const details = within(within(canvasElement).getByRole('region', { name: 'Details' }));
    await expect(details.getByText('English')).toBeVisible();
    await expect(details.queryByText(/Release date|Official site|Also known as|Production companies/i)).toBeNull();
    await expect(details.queryByRole('link')).toBeNull();
  },
};
