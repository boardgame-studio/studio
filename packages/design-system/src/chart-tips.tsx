'use client';

import { useState, type ReactNode } from 'react';

interface Tip {
  text: string;
  x: number;
  y: number;
}

const markOf = (target: EventTarget) =>
  target instanceof Element ? target.closest<SVGElement>('[data-tip]') : null;

/** Shows the exact values of a mark in a chart, beside the pointer or the mark with the focus. */
export function ChartTips({ children }: { children: ReactNode }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const show = (mark: SVGElement | null, x: number, y: number) => {
    setTip(mark === null ? null : { text: mark.dataset.tip ?? '', x, y });
  };
  return (
    <div
      className="grid gap-5"
      onPointerMove={(event) => {
        show(markOf(event.target), event.clientX, event.clientY);
      }}
      onPointerLeave={() => {
        setTip(null);
      }}
      onFocus={(event) => {
        const mark = markOf(event.target);
        if (mark?.matches(':focus-visible') !== true) return;
        const { left, top, width, height } = mark.getBoundingClientRect();
        show(mark, left + width / 2, top + height / 2);
      }}
      onBlur={() => {
        setTip(null);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setTip(null);
      }}
    >
      {children}
      {tip !== null && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-50 max-w-72 rounded-lg bg-ink px-2.5 py-1.5 text-sm text-page"
          style={{
            // Towards the middle of the window, so that it never leaves it.
            ...(tip.x > window.innerWidth / 2
              ? { right: window.innerWidth - tip.x + 14 }
              : { left: tip.x + 14 }),
            ...(tip.y > window.innerHeight / 2
              ? { bottom: window.innerHeight - tip.y + 12 }
              : { top: tip.y + 16 }),
          }}
        >
          {tip.text}
        </div>
      )}
    </div>
  );
}
