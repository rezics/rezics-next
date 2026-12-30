import type { Meta, StoryObj } from '@storybook/react-vite';
import { ProfilePreview } from '@rezics/ui/profile-preview';
import { Button } from '@rezics/ui/shadcn/button';
import { useState } from 'react';
import { expect, screen, within } from 'storybook/test';
import { profileImages } from '../../../accounts/preview/artwork';
import { ProfileCard, type ProfileCardProps } from '../../../accounts/preview/profile-card';
import {
  profileArtwork,
  reviewerAvatar,
  reviewerBanner,
  reviewerBio,
  authorAvatar,
  authorBanner,
} from '../../../kernel/fixtures/profile-artwork';
import { m } from '../../../paraglide/messages.js';
import { PresencePreview } from '../../../presence';
import { AccountPresence } from '../../../presence/indicators';
import { getLocale } from '../../../paraglide/runtime.js';
import { accountHref } from '../../../subject/subject-href';

type Example = ProfileCardProps & { relationship: 'new' | 'following' | 'self'; placement: 'card' | 'link' };

function ExampleCard({ relationship, placement, ...props }: Example) {
  const [following, setFollowing] = useState(relationship === 'following');
  const options = { locale: getLocale() };
  const count = new Intl.NumberFormat(options.locale);
  const card = (
    <ProfileCard
      {...props}
      action={
        relationship === 'self' ? null : (
          <Button
            className="min-w-20 rounded-full px-4 pointer-coarse:min-h-11"
            variant={following ? 'outline' : 'default'}
            onClick={() => setFollowing(!following)}
          >
            {following ? m.library_following() : m.library_follow()}
          </Button>
        )
      }
      stats={
        props.stats === null ? null : (
          <>
            <span>{m.subject_review_profile_reviews({ count: count.format(494) }, options)}</span>
            <span>
              {m.subject_review_profile_followers({ count: count.format(2002 + Number(following)) }, options)}
            </span>
          </>
        )
      }
    />
  );
  return placement === 'card' ? (
    <div className="mx-auto w-[21rem] max-w-full overflow-hidden rounded-2xl shadow-xl ring-1 ring-foreground/10">
      {card}
    </div>
  ) : (
    <ProfilePreview name={props.name} card={card}>
      <a className="font-semibold underline underline-offset-4" href={props.href}>
        {props.name}
      </a>
    </ProfilePreview>
  );
}

const meta = {
  title: 'Community/Profiles/Profile Card',
  component: ProfileCard,
  subcomponents: { ProfilePreview },
  argTypes: {
    relationship: { control: 'radio', options: ['new', 'following', 'self'] },
    placement: { control: 'radio', options: ['card', 'link'] },
  },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A public identity with an optional banner, three lines of biography and admitted activity. The examples simulate following in memory. Open Review Section to try the account lookup and audience controls.',
      },
    },
  },
  args: {
    id: '0193b700-0000-7000-8000-000000000001',
    name: 'Gwen Field',
    subtitle: '@gwen-field',
    href: accountHref(getLocale(), 'gwen-field'),
    avatar: reviewerAvatar,
    banner: reviewerBanner,
    bio: reviewerBio,
    verifiedAs: 'Gwen Field',
    relationship: 'new',
    placement: 'card',
  },
  render: (args) => (
    <main className="flex min-h-[min(100dvh,36rem)] items-center justify-center p-4">
      <ExampleCard key={args.relationship} {...args} />
    </main>
  ),
} satisfies Meta<Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Complete: Story = {};
export const RecentlyActive: Story = {
  render: (args) => (
    <PresencePreview
      entries={[{ topic: { kind: 'account', accountId: meta.args.id }, value: { users: [], recent: true } }]}
    >
      {meta.render({ ...args, status: <AccountPresence accountId={meta.args.id} /> })}
    </PresencePreview>
  ),
};
export const MultipleCrops: Story = {
  args: profileImages({
    id: meta.args.id,
    title: meta.args.name,
    types: ['schema:Person'],
    cover: null,
    artwork: profileArtwork(reviewerAvatar, reviewerBanner),
  }),
};
export const OnHoverOrFocus: Story = { args: { placement: 'link' } };
export const Following: Story = { args: { relationship: 'following', banner: authorBanner } };
export const OwnProfile: Story = { args: { relationship: 'self' } };
export const WithoutBanner: Story = { args: { banner: null, verifiedAs: undefined } };
export const HandleOnly: Story = {
  args: { name: '@gwen-field', avatar: null, banner: null, verifiedAs: undefined, bio: null, stats: null },
};
export const LongBiography: Story = {
  args: {
    bio: '我習慣帶著小說去旅行，沿著作者筆下的街道散步。讀到一座不存在的車站，就在地圖上畫出它可能的位置。\n平時也翻譯城市文學，偶爾整理舊書攤上找到的手繪路線圖，和不同語言的讀者交換筆記。',
    bioLang: 'zh-Hant',
  },
};
export const Organization: Story = {
  args: {
    name: 'International Reading Circle for Contemporary Poetry and Literature in Translation · 共讀文學',
    organization: true,
    subtitle: '@readers_across_languages',
    href: accountHref(getLocale(), 'readers_across_languages'),
    avatar: authorAvatar,
    verifiedAs: undefined,
    bio: 'We meet every Thursday to compare translations of the same poem.',
    stats: null,
  },
};
export const LongHandle: Story = {
  args: {
    name: 'Gwen',
    subtitle: '@gwen_field_city_maps_and_translations_from_the_harbour_archives',
    href: accountHref(getLocale(), 'gwen_field_city_maps_and_translations_from_the_harbour_archives'),
    verifiedAs: undefined,
  },
};
export const RightToLeft: Story = {
  args: {
    name: 'نادي قراء الميناء',
    bio: 'نقرأ روايات من مدن ساحلية ونرسم خرائط للأماكن التي تصفها. نلتقي مرة كل شهر.',
    bioLang: 'ar',
    verifiedAs: undefined,
    organization: true,
  },
  decorators: [
    (Story) => (
      <div dir="rtl">
        <Story />
      </div>
    ),
  ],
};
export const WithheldArtwork: Story = {
  args: {
    banner: { ...reviewerBanner, withheld: 'suitability' },
    avatar: { ...reviewerAvatar, withheld: 'suitability' },
  },
};
export const ImageFailure: Story = {
  args: { banner: { ...reviewerBanner, media: '0193d000-0000-7000-8000-000000009999' } },
};
export const KeyboardFollow: Story = {
  tags: ['!dev', 'interaction'],
  args: { placement: 'link' },
  play: async ({ canvas, userEvent }) => {
    const link = canvas.getByRole('link', { name: 'Gwen Field' });
    await userEvent.tab();
    const card = within(await screen.findByRole('group', { name: 'Gwen Field' }));
    await userEvent.tab();
    await expect(card.getByRole('button', { name: m.library_follow() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(card.getByRole('button', { name: m.library_following() })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(link).toHaveFocus();
  },
};
