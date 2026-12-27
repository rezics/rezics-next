import { planOpeningCalendar } from '@rezics/openings/calendar';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useMemo, useState } from 'react';
import { activityLabel, help, line, money, span } from '../openings/shared';
import { m } from '../paraglide/messages.js';
import type { Simulation } from './scenario';

export function Calendar({ model }: { model: Simulation }) {
  const [open, setOpen] = useState(false);
  return (
    <NativeDisclosure
      className="border-y"
      label={<span className="grow">{m.opening_lab_calendar()}</span>}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {open && <Proposal model={model} />}
    </NativeDisclosure>
  );
}

function Proposal({ model }: { model: Simulation }) {
  const { definition, replies, at } = model;
  const { activities, windows, timezone } = definition;
  const { openings, closed, seats, net } = useMemo(
    () => planOpeningCalendar(definition, replies, at),
    [definition, replies, at],
  );
  const period = (id: string) =>
    span(
      windows.find((w) => w.id === id)!,
      timezone,
    );
  return (
    <section aria-label={m.opening_lab_calendar()} className="grid min-w-0 gap-3 tabular-nums">
      <div className={line + ' justify-between font-semibold'}>
        <div className={line}>
          <h2>
            {m.opening_lab_calendar_open()} · {openings.length} / {windows.length}
          </h2>
          <span className="font-normal text-muted-foreground">{timezone}</span>
        </div>
        <div className={line}>
          <span>
            {m.library_team_seats()} · {seats}
          </span>
          <span className="text-primary">
            {m.opening_net()} · {money(definition, net)}
          </span>
        </div>
      </div>
      <p className={help}>{m.opening_lab_calendar_help()}</p>
      {!!openings.length && (
        <ul className="divide-y">
          {openings.map((plan) => (
            <li
              key={plan.windowId}
              className="grid min-w-0 items-start gap-x-4 gap-y-1 py-2 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto]"
            >
              <span className="font-medium">{period(plan.windowId)}</span>
              <div className="grid gap-1 text-muted-foreground">
                {activities.map((activity) => {
                  const room = plan.lines.find((entry) => entry.activityId === activity.id);
                  return (
                    room && (
                      <span key={activity.id}>
                        {room.seats} × {activityLabel(activities, activity)}
                      </span>
                    )
                  );
                })}
              </div>
              <strong className="@3xl:text-end">{money(definition, plan.net)}</strong>
            </li>
          ))}
        </ul>
      )}
      {!!closed.length && (
        <div className="grid min-w-0 gap-1 border-t pt-3">
          <h3 className="font-medium">{m.opening_lab_calendar_closed()}</h3>
          <ul className="grid gap-2 text-muted-foreground">
            {closed.map(({ windowId, reason }) => (
              <li key={windowId} className={line + ' justify-between gap-y-0'}>
                <span>{period(windowId)}</span>
                <span>
                  {reason === 'overlap' ? m.opening_lab_calendar_overlap() : m.opening_lab_calendar_unavailable()}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
