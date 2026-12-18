import type { ComponentProps } from 'react';
import { Calendar as ShadcnCalendar } from '@rezics/ui/shadcn/calendar';

type CalendarProps = ComponentProps<typeof ShadcnCalendar>;
// Storybook filters large sets of inherited props. Keep the DayPicker options that Calendar defaults.
type DocumentedProps = CalendarProps & Pick<CalendarProps, 'captionLayout' | 'showOutsideDays'>;

/** @import import { Calendar } from '@rezics/ui/shadcn/calendar'; */
export const Calendar: (props: DocumentedProps) => ReturnType<typeof ShadcnCalendar> = ShadcnCalendar;
