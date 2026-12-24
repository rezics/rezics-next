import type { ReactNode } from 'react';
import { Avatar, AvatarFallback } from '../shadcn/avatar';
import { cn } from '../utils';

const tones = [
  'bg-indigo-100 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-200',
  'bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200',
  'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200',
  'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200',
  'bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200',
  'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200',
];

// A local recognition cue. No account identifier or image URL is attached to the element.
function tone(id: string) {
  let n = 0;
  for (let i = 0; i < id.length; i++) n = (Math.imul(n, 31) + id.charCodeAt(i)) >>> 0;
  return tones[n % tones.length];
}

/** Decorative monogram beside an admitted name, address or identifier. */
export function AccountAvatar({
  accountId,
  organization = false,
  size = 'lg',
  children,
}: {
  accountId: string | null;
  organization?: boolean;
  size?: 'default' | 'lg' | 'xl';
  children: ReactNode;
}) {
  return (
    <Avatar
      aria-hidden="true"
      size={size === 'xl' ? 'lg' : size}
      className={cn(size === 'xl' && 'data-[size=lg]:size-14', organization && 'rounded-lg after:rounded-lg')}
    >
      <AvatarFallback
        className={cn(
          'font-semibold',
          accountId && tone(accountId),
          organization && 'rounded-lg',
          size === 'xl' && 'text-lg',
        )}
      >
        {children}
      </AvatarFallback>
    </Avatar>
  );
}
