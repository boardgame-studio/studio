import type { ReactNode } from 'react';

/** A page of the menu, with the space around it that all of them have. */
export function Page({ children }: { children: ReactNode }) {
  return <div className="site px-9 py-8 max-md:px-5 max-md:py-6">{children}</div>;
}
