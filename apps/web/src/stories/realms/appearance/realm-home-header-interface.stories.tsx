import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useQuery } from '@tanstack/react-query';
import { createKernelClient } from '@rezics/client';
import { expect, userEvent, within } from 'storybook/test';
import { RealmHomeHeader, RealmImageSources } from '../../../community/realm-home-header';
import { loadRealmPage } from '../../../community/realm-page-model';
import type { RealmAppearanceSnapshot } from '../../../community/realm-presentation';
import {
  appearanceAddress,
  appearancePath,
  appearanceRecording,
  available,
  image,
  bannerImage,
} from '../../../kernel/fake/community';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PatternStory } from '../../page';

const title = `A reading room for every interpretation — ${'UnbrokenRealmTitle'.repeat(10)}`;
const description = `${'Read together, compare interpretations, and make room for other readers. '.repeat(12)}\n${'UnbrokenDescription'.repeat(18)}\nThe final supplied description stays readable.`;
const rulesText = `${'Mark spoilers and discuss the work with care. '.repeat(24)}\n${'UnbrokenRule'.repeat(18)}\nThe final supplied rule stays readable.`;
const firstNote = `First reader's local reading note — ${'LongParticipationLabel'.repeat(6)}`;
const secondNote = `Second reader's local reading note — ${'LongParticipationLabel'.repeat(6)}`;
const avatarHolder = `Avatar illustrator — ${'UnbrokenCredit'.repeat(14)}`;
const bannerHolder = `Banner photographer — ${'UnbrokenCredit'.repeat(14)}`;

async function loadExample() {
  const snapshot: RealmAppearanceSnapshot = {
    ...available,
    title,
    avatar: {
      state: 'available',
      value: {
        ...image,
        credit: {
          rightsHolder: avatarHolder,
          via: { name: 'Avatar original source', url: 'https://example.org/avatar' },
          license: 'CC0-1.0',
          obligations: [],
        },
      },
    },
    banner: {
      state: 'available',
      value: {
        ...bannerImage,
        credit: {
          rightsHolder: bannerHolder,
          via: { name: 'Banner original source', url: 'https://example.org/banner' },
          license: 'CC-BY-SA-4.0',
          obligations: ['cc:Attribution', 'cc:ShareAlike'],
        },
      },
    },
    rules: {
      state: 'available',
      value: { ...available.presentation.rules!, title: 'Reading room rules', summary: rulesText, sections: [] },
    },
  };
  const client = createKernelClient('https://kernel.story', {
    fetch: Object.assign(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const response = await appearanceRecording(request, snapshot);
        if (!response) throw new Error(`Unexpected header request: ${request.url}`);
        const { status, ...body } = response;
        if (body.realm && typeof body.realm === 'object') body.realm = { ...body.realm, summary: description };
        if (body.presentation && typeof body.presentation === 'object')
          body.presentation = { ...body.presentation, description };
        return Response.json(body, { status });
      },
      { preconnect: fetch.preconnect },
    ),
  });
  return loadRealmPage(
    client,
    new Request(`https://site.story/en${appearancePath}`),
    {},
    { address: appearanceAddress },
    'anonymous',
  );
}

function HeaderExamples() {
  const query = useQuery({
    queryKey: ['realm-home-header-interface'],
    queryFn: loadExample,
  });
  if (!query.data) return <p role="status">{m.realm_shelf_unavailable()}</p>;
  const { realm } = query.data;
  return (
    <div className="grid min-w-0 gap-8 p-4 md:grid-cols-2">
      <div data-header-case="first" className="min-w-0 max-w-[390px]">
        <RealmHomeHeader
          realm={realm}
          participation={
            <details>
              <NativeDisclosureSummary className="cursor-pointer focus-visible:ring-3 focus-visible:ring-ring/30">
                {firstNote}
              </NativeDisclosureSummary>
              <p>First reader's supplied note.</p>
            </details>
          }
        />
        <RealmImageSources realm={realm} />
      </div>
      <div data-header-case="second" dir="rtl" className="min-w-0 max-w-[390px]">
        <RealmHomeHeader
          realm={realm}
          participation={
            <details>
              <NativeDisclosureSummary className="cursor-pointer focus-visible:ring-3 focus-visible:ring-ring/30">
                {secondNote}
              </NativeDisclosureSummary>
              <p>Second reader's supplied note.</p>
            </details>
          }
        />
        <RealmImageSources realm={realm} />
      </div>
      <RealmHomeHeader
        realm={{
          ...realm,
          title: 'Withheld Realm identity',
          summary: 'Withheld description',
          presentation: { state: 'hidden', value: null },
        }}
        participation={<p>Withheld participation</p>}
      />
    </div>
  );
}

const meta = {
  title: 'Realms/Appearance/Realm Header',
  id: 'patterns-community-realm-home-header-interface',
  component: RealmHomeHeader,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Two views of one Realm keep independent controls with long names, rules and image sources.',
      },
    },
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
      },
    },
  },
} satisfies Meta<typeof RealmHomeHeader>;
export default meta;
type Story = StoryObj;

export const IndependentHeaders: Story = {
  render: () => (
    <PatternStory path={appearancePath}>
      <HeaderExamples />
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findAllByRole('heading', { level: 1, name: title });
    const first = canvasElement.querySelector<HTMLElement>('[data-header-case="first"]')!;
    const second = canvasElement.querySelector<HTMLElement>('[data-header-case="second"]')!;
    await expect(within(first).getByRole('heading', { level: 1 })).toHaveTextContent(title);
    await expect(within(second).getByRole('heading', { level: 1 })).toHaveTextContent(title);
    for (const header of [first, second]) {
      await expect(header.textContent).toContain(description);
      for (const paragraph of rulesText.split('\n')) await expect(header.textContent).toContain(paragraph);
      await expect(within(header).getByRole('link', { name: m.board_community_rules_revision() })).toHaveAttribute(
        'href',
        `/${getLocale()}/posts/${available.presentation.rules!.postId}/revisions/${available.presentation.rules!.revisionId}`,
      );
      await expect(within(header).getByText(m.realm_appearance_icon())).toBeVisible();
      await expect(within(header).getByText(m.realm_appearance_banner())).toBeVisible();
      for (const [name, url, holder, license] of [
        ['Avatar original source', 'https://example.org/avatar', avatarHolder, 'CC0-1.0'],
        ['Banner original source', 'https://example.org/banner', bannerHolder, 'CC-BY-SA-4.0'],
      ] as const) {
        await expect(within(header).getByRole('link', { name })).toHaveAttribute('href', url);
        await expect(header.textContent).toContain(holder);
        await expect(header.textContent).toContain(license);
      }
    }
    const firstDisclosure = first.querySelector('details')!;
    const secondDisclosure = second.querySelector('details')!;
    firstDisclosure.querySelector('summary')!.focus();
    await userEvent.keyboard('{Enter}');
    await expect(firstDisclosure).toHaveAttribute('open');
    await expect(secondDisclosure).not.toHaveAttribute('open');
    await userEvent.click(secondDisclosure.querySelector('summary')!);
    await expect(secondDisclosure).toHaveAttribute('open');
    await expect(firstDisclosure).toHaveAttribute('open');
    await userEvent.click(firstDisclosure.querySelector('summary')!);
    await expect(firstDisclosure).not.toHaveAttribute('open');
    await expect(secondDisclosure).toHaveAttribute('open');
    await expect(canvasElement.textContent).not.toContain('Withheld');
  },
};
