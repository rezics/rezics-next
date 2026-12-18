import type { SoftwareDemoPresentation } from '../../../features/catalogue/software-overview/demo-presentation';
import { fieldnotes, fieldnotesDeveloper } from '../../../kernel/fake/software-showcase';

export const fieldnotesPresentation = {
  subject: fieldnotes.id,
  developer: fieldnotesDeveloper.label,
  installation: {
    href: '/media/software-fieldnotes-demo/fieldnotes-install.txt',
    filename: 'fieldnotes-install.txt',
    manual:
      'Download the sample and open it in a text editor to inspect the fictional package identity and version. Fieldnotes is a Storybook example and installs no software.',
  },
} satisfies SoftwareDemoPresentation;
