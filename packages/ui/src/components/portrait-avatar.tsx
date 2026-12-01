import type { ComponentProps, ReactElement } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '../shadcn/avatar';

export type PortraitAvatarProps = Pick<ComponentProps<typeof Avatar>, 'className' | 'lang' | 'size'> & {
  name: string;
  src?: string | undefined;
  icon?: ReactElement | null | undefined;
  emoji: string;
};

export function PortraitAvatar({ name, src, icon, emoji, ...props }: PortraitAvatarProps) {
  return (
    <Avatar {...props} role="img" aria-label={name}>
      {src ? <AvatarImage src={src} alt="" /> : null}
      <AvatarFallback aria-hidden="true">{icon ?? emoji}</AvatarFallback>
    </Avatar>
  );
}
