import { Button } from '@rezics/ui/shadcn/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@rezics/ui/shadcn/dropdown-menu';
import { TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { ChevronDown } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';

export function GameSections({
  sections,
  current,
  select,
}: {
  sections: { id: string; label: string }[];
  current: string;
  select: (panel: string) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  const labels = JSON.stringify(sections.map(({ id, label }) => [id, label]));
  useLayoutEffect(() => {
    const area = row.current!;
    const tabs = list.current!;
    function fades() {
      tabs.toggleAttribute('data-before', tabs.scrollLeft > 1);
      tabs.toggleAttribute('data-after', tabs.scrollLeft + tabs.clientWidth < tabs.scrollWidth - 1);
    }
    function measure() {
      setOverflow(tabs.scrollWidth > area.clientWidth);
      const active = tabs.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!active) return;
      const section = active.getBoundingClientRect();
      const bounds = tabs.getBoundingClientRect();
      if (section.left < bounds.left + 24) tabs.scrollLeft += section.left - bounds.left - 24;
      else if (section.right > bounds.right - 24) tabs.scrollLeft += section.right - bounds.right + 24;
      fades();
    }
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(area);
    resize.observe(tabs);
    tabs.addEventListener('scroll', fades);
    return () => {
      resize.disconnect();
      tabs.removeEventListener('scroll', fades);
    };
  }, [current, labels, overflow]);
  return (
    <div ref={row} className="flex min-w-0 items-center border-b">
      <TabsList ref={list} aria-label="Game sections" variant="line" className="game-sections">
        {sections.map(({ id, label }) => (
          <TabsTrigger key={id} id={'game-panel-' + id} value={id}>
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      {overflow && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button size="icon-sm" variant="ghost" aria-label="All game sections" title="All game sections" />}
          >
            <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup value={current} onValueChange={select}>
              {sections.map(({ id, label }) => (
                <DropdownMenuRadioItem closeOnClick key={id} value={id}>
                  {label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
