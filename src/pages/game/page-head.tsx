import type { ReactNode } from 'react';

/** The name of a page, and what it is for. */
export function PageHead({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <h2 className="text-[28px] leading-tight">{title}</h2>
      <p className="max-w-[62ch] text-quiet">{children}</p>
    </div>
  );
}
