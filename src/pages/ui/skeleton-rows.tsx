import { Skeleton } from '@boardgame-studio/studio-pages/ui/state';

/** The shapes of a list on its way, with the lines between its rows. `className` has their height. */
export function SkeletonRows({ count = 3, className }: { count?: number; className: string }) {
  return Array.from({ length: count }, (_, row) => (
    <div key={row} className="border-t border-line py-2">
      <Skeleton className={className} />
    </div>
  ));
}
