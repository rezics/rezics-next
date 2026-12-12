import { Button } from '@rezics/ui/shadcn/button';
import type { ComponentProps } from 'react';

export const actionClass = 'ui-control shrink';

export function ExportAction(props: ComponentProps<typeof Button>) {
  return <Button className={actionClass} {...props} />;
}
