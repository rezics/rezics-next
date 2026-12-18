import type { SoftwareDemoPresentation } from '../../../features/catalogue/software-overview/demo-presentation';
import {
  fieldnotes,
  fieldnotesCurrent,
  fieldnotesDeveloper,
  fieldnotesWebsite,
} from '../../../kernel/fake/software-showcase';

export const fieldnotesPresentation = {
  subject: fieldnotes.id,
  developer: fieldnotesDeveloper.label,
  subtitle: 'Field notes worth keeping',
  installation: {
    href: '/media/software-fieldnotes-demo/fieldnotes-install.txt',
    filename: 'fieldnotes-install.txt',
    manual:
      'Download the sample and open it in a text editor to inspect the fictional package identity and version. Fieldnotes is a Storybook example and installs no software.',
  },
  metrics: [
    { icon: 'size', value: '48 MiB', label: 'Download size', detail: 'The simulated desktop package is 48 MiB.' },
    { icon: 'price', value: 'Free', label: 'Price', detail: 'The simulated release has no purchase price.' },
    {
      icon: 'risk',
      value: 'Limited',
      label: 'App permissions',
      detail: 'The fixture describes local notebooks and files selected by the reader.',
    },
    {
      icon: 'support',
      value: 'Community',
      label: 'Support',
      detail: 'The fictional project maintains an issue tracker and a volunteer community.',
    },
    {
      icon: 'age',
      value: 'All ages',
      label: 'Age rating',
      detail: 'The synthetic app is a private notebook without public content.',
    },
    {
      icon: 'downloads',
      value: '8.4K',
      label: 'Downloads per month',
      detail: 'This fictional catalogue estimates 8,400 downloads over one month.',
    },
  ],
  release: {
    title: `Changes in version ${fieldnotesCurrent.version}`,
    notes: ['Find an observation by its place name from the map.'] as const,
  },
  links: [
    { label: 'Project website', href: fieldnotesWebsite },
    { label: 'User guide', href: 'https://fieldnotes.example/guide' },
    { label: 'Translations', href: 'https://fieldnotes.example/translations' },
    { label: 'Report an issue', href: 'https://fieldnotes.example/issues' },
    { label: 'Release manifest', href: 'https://fieldnotes.example/releases/2.4.0/manifest' },
  ],
  tags: ['fieldwork', 'notebooks', 'maps', 'photography', 'offline'].map((label) => ({
    label,
    href: `/en/search?q=${encodeURIComponent(label)}`,
  })),
  architectures: ['aarch64', 'x86_64'],
} satisfies SoftwareDemoPresentation;
