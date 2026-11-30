"use client";

import { useEffect, useState } from "react";

export interface NavItem {
  id: string;
  label: string;
  number: string;
}

/** In-page navigation for the result sections; highlights the section in view. */
export function SectionNav({ items }: { items: NavItem[] }) {
  const [active, setActive] = useState(items[0]?.id ?? "");

  useEffect(() => {
    const els = items.map((i) => document.getElementById(i.id)).filter((e): e is HTMLElement => !!e);
    if (!els.length) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-80px 0px -55% 0px", threshold: 0 },
    );
    els.forEach((e) => obs.observe(e));
    return () => obs.disconnect();
  }, [items]);

  return (
    <nav aria-label="Sections" className="pit-scroll overflow-x-auto">
      <ol className="flex min-w-max items-center gap-1">
        {items.map((i) => {
          const on = active === i.id;
          return (
            <li key={i.id}>
              <a
                href={`#${i.id}`}
                aria-current={on ? "true" : undefined}
                onClick={() => setActive(i.id)}
                className={`block rounded-[4px] px-3 py-1.5 text-[14px] font-medium transition-colors ${
                  on ? "bg-black/[0.06] text-ink" : "text-ink/80 hover:bg-black/[0.05] hover:text-ink"
                }`}
              >
                {i.label}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
