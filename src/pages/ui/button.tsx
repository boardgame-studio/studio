import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from './cn.js';

const button = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border font-semibold whitespace-nowrap transition-[filter] hover:brightness-110 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-[1.15em] [&_svg]:shrink-0',
  {
    variants: {
      look: {
        /** The page's main action: play, host, publish. */
        play: 'border-play bg-play text-on-play',
        /** The main action where the page is about code. */
        dev: 'border-dev bg-dev text-on-dev',
        plain: 'border-line bg-raised text-ink',
        ghost: 'border-transparent text-quiet hover:bg-raised hover:text-ink',
        danger: 'border-bad/50 bg-transparent text-bad hover:bg-bad/10',
      },
      size: {
        normal: 'min-h-11 px-4.5 text-[15px]',
        small: 'min-h-9 px-3 text-sm',
        icon: 'size-11 text-base',
      },
    },
    defaultVariants: { look: 'plain', size: 'normal' },
  },
);

type Props = ComponentProps<'button'> & VariantProps<typeof button> & { asChild?: boolean };

/** `asChild` gives the look to its child instead, for a link that looks like a button. */
export function Button({ look, size, asChild = false, className, ...props }: Props) {
  const classes = cn(button({ look, size }), className);
  return asChild ? (
    <Slot.Root className={classes} {...props} />
  ) : (
    <button type="button" className={classes} {...props} />
  );
}
