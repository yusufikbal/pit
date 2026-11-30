"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { todayIso } from "@/lib/dates";
import { computeLayout, LAYOUT } from "@/lib/timeline/layout";
import { renderTimelineSvgBody } from "@/lib/timeline/renderSvg";
import { TONE } from "@/lib/timeline/theme";
import type { PatentResult } from "@/lib/types";
import { Section, type SectionTone } from "./Section";
import { TimelineEventDetail } from "./TimelineEvent";
import { TimelineExport } from "./TimelineExport";
import { TimelineFilters, type TimelineMode } from "./TimelineFilters";

interface PopoverPos {
  id: string;
  left: number;
  top: number;
  placeAbove: boolean;
}

const POPOVER_W = 300;

export function HorizontalTimeline({ result, number, tone }: { result: PatentResult; number?: string; tone?: SectionTone }) {
  const [mode, setMode] = useState<TimelineMode>("key");
  const [hover, setHover] = useState<PopoverPos | null>(null);
  const [pinned, setPinned] = useState<PopoverPos | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef(new Map<string, HTMLButtonElement>());

  const keyEvents = useMemo(() => result.timeline.filter((e) => e.key), [result.timeline]);
  const allEvents = useMemo(() => result.timeline.filter((e) => e.inAll !== false), [result.timeline]);
  const events = mode === "key" ? keyEvents : allEvents;
  const today = todayIso();
  const layout = useMemo(() => computeLayout(events, { today }), [events, today]);
  const [edges, setEdges] = useState({ left: false, right: false });
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const active = pinned ?? hover;
  const svgMarkup = useMemo(
    () => renderTimelineSvgBody(layout, { selectedId: active?.id ?? null }),
    [layout, active?.id],
  );

  const positionFor = useCallback((id: string): PopoverPos | null => {
    const el = nodeRefs.current.get(id);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const left = Math.min(Math.max(12, cx - POPOVER_W / 2), window.innerWidth - POPOVER_W - 12);
    const placeAbove = r.bottom + 260 > window.innerHeight && r.top > 280;
    return { id, left, top: placeAbove ? r.top - 10 : r.bottom + 10, placeAbove };
  }, []);

  // Show the edge fades only where there is more content to scroll to.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () =>
      setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    update();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [layout]);

  // Keep a pinned popover attached while scrolling/resizing; drop hover popovers.
  useEffect(() => {
    const update = () => {
      setHover(null);
      setPinned((p) => (p ? positionFor(p.id) : null));
    };
    const sc = scrollRef.current;
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    sc?.addEventListener("scroll", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
      sc?.removeEventListener("scroll", update);
    };
  }, [positionFor]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPinned(null);
        setHover(null);
      }
    };
    const onDoc = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest("[data-pit-popover]") && !t.closest("[data-pit-node]")) setPinned(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDoc);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDoc);
    };
  }, []);

  // Reset interaction state when the data or mode changes.
  useEffect(() => {
    setPinned(null);
    setHover(null);
    // Bring "today" into view (right-aligned) on wide timelines; otherwise start at the oldest event.
    const el = scrollRef.current;
    if (el) {
      const t = layoutRef.current.today;
      el.scrollTo({ left: t && el.scrollWidth > el.clientWidth ? Math.max(0, t.x - el.clientWidth + 170) : 0 });
    }
  }, [result.normalizedNumber, result.dataSource, mode]);

  const activeEvent = active ? events.find((e) => e.id === active.id) : null;

  return (
    <Section
      id="timeline"
      number={number}
      tone={tone}
      title="Procedural timeline"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <TimelineFilters mode={mode} onChange={setMode} counts={{ key: keyEvents.length, all: allEvents.length }} />
          <TimelineExport result={result} events={events} mode={mode} />
        </div>
      }
    >
      {events.length === 0 ? (
        <p className="py-10 text-center text-[14px] text-stone-500">
          {result.timeline.length === 0
            ? "No timeline events could be derived from the available Register data."
            : "No key events. Switch to “All events” to see all records."}
        </p>
      ) : (
        <>
          <div className="relative overflow-hidden rounded-[6px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_0_0_1px_rgba(0,0,0,0.035)]">
          <div
            ref={scrollRef}
            className="pit-scroll overflow-x-auto overflow-y-hidden"
            tabIndex={0}
            aria-label="Timeline, scroll horizontally"
          >
            <div className="relative mx-auto" style={{ width: layout.width, height: layout.height }}>
              <svg
                width={layout.width}
                height={layout.height}
                viewBox={`0 0 ${layout.width} ${layout.height}`}
                role="img"
                aria-label={`Timeline with ${events.length} events from ${events[0].date} to ${events[events.length - 1].date}`}
                dangerouslySetInnerHTML={{ __html: svgMarkup }}
              />
              {layout.items.map((it) => {
                const above = it.side === "above";
                const top = above ? it.labelY : layout.axisY + LAYOUT.nodeRadius + 2;
                const bottom = above ? layout.axisY - LAYOUT.nodeRadius - 2 : it.labelY + it.labelHeight;
                const w = LAYOUT.labelWidth;
                const handlers = {
                  onMouseEnter: () => !pinned && setHover(positionFor(it.event.id)),
                  onMouseLeave: () => setHover(null),
                  onClick: () => {
                    setHover(null);
                    setPinned((p) => (p?.id === it.event.id ? null : positionFor(it.event.id)));
                  },
                };
                return (
                  <div key={it.event.id}>
                    {/* Label + stem: focusable */}
                    <button
                      type="button"
                      data-pit-node
                      ref={(el) => {
                        if (el) nodeRefs.current.set(it.event.id, el);
                        else nodeRefs.current.delete(it.event.id);
                      }}
                      aria-label={`${it.dateText}: ${it.event.title}${it.event.party ? `, ${it.event.party}` : ""}`}
                      aria-expanded={pinned?.id === it.event.id}
                      className="absolute cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-brand-blue"
                      style={{ left: it.x - w / 2, width: w, top, height: bottom - top }}
                      onFocus={() => !pinned && setHover(positionFor(it.event.id))}
                      onBlur={() => setHover(null)}
                      {...handlers}
                    />
                    {/* Node hit area */}
                    <div
                      data-pit-node
                      aria-hidden
                      className="absolute cursor-pointer rounded-full"
                      style={{ left: it.x - 14, top: layout.axisY - 14, width: 28, height: 28 }}
                      {...handlers}
                    />
                  </div>
                );
              })}
            </div>
          </div>
          {/* Edge fades: labels cut by the scroll area fade out instead of being clipped hard. */}
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-white to-transparent transition-opacity duration-200 ${edges.left ? "opacity-100" : "opacity-0"}`}
          />
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-white to-transparent transition-opacity duration-200 ${edges.right ? "opacity-100" : "opacity-0"}`}
          />
          </div>

          <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-1.5 text-[12.5px] text-mute" aria-label="Legend">
            {(
              [
                ["grant", "Grant"],
                ["opposition", "Opposition"],
                ["appeal", "Appeal"],
                ["positive", "Final, favourable"],
                ["negative", "Final revocation"],
              ] as const
            ).map(([k, label]) => (
              <li key={k} className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: TONE[k].fill }} aria-hidden />
                {label}
              </li>
            ))}
            <li className="flex items-center gap-1.5">
              <span className="size-2 rounded-full border border-dashed border-stone-500" aria-hidden />
              Scheduled
            </li>
            <li className="flex items-center gap-1.5">
              <span className="flex size-2 items-center justify-center rounded-full bg-stone-500" aria-hidden>
                <span className="size-[3px] rounded-full bg-white" />
              </span>
              Calculated
            </li>
            <li className="ml-auto text-stone-400">Not to time scale</li>
          </ul>
        </>
      )}

      {active &&
        activeEvent &&
        createPortal(
        <div
          data-pit-popover
          className="fixed z-40 pit-fade-up"
          style={{
            left: active.left,
            top: active.placeAbove ? undefined : active.top,
            bottom: active.placeAbove ? window.innerHeight - active.top : undefined,
          }}
          onMouseEnter={() => hover && setHover(hover)}
        >
          <TimelineEventDetail event={activeEvent} pinned={!!pinned} onClose={() => setPinned(null)} />
        </div>,
          document.body,
        )}
    </Section>
  );
}
