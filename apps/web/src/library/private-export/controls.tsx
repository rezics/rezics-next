import { Button } from '@rezics/ui/shadcn/button';
import type { ComponentProps } from 'react';

export const actionClass = 'ui-control h-auto min-h-11 max-w-full shrink whitespace-normal text-start';

export function ExportAction(props: ComponentProps<typeof Button>) {
  return <Button className={actionClass} {...props} />;
}
