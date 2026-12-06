import { MessagesSquare } from 'lucide-react';
import type { NavigationContribution } from '../shell/navigation';
import { m } from '../paraglide/messages.js';

export const threadsNavigation: readonly NavigationContribution[] = [
  {
    id: 'content.discussions',
    kind: 'navigation',
    group: 'primary',
    order: 20,
    href: '/discussions',
    match: 'prefix',
    label: ({ locale }) => m.board_directory_discussion({}, { locale }),
    icon: MessagesSquare,
  },
];
