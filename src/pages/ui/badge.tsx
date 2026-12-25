import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from './cn.js';

const badge = cva(
  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-0.5 text-[13px] leading-5 font-semibold whitespace-nowrap [&_svg]:size-3.5',
  {
    variants: {
      role: {
        neutral: 'bg-quiet/12 text-quiet',
        play: 'bg-play/12 text-play',
        dev: 'bg-dev/12 text-dev',
        lab: 'bg-lab/12 text-lab',
        ok: 'bg-ok/12 text-ok',
        bad: 'bg-bad/12 text-bad',
      },
    },
    defaultVariants: { role: 'neutral' },
  },
);

type Props = Omit<ComponentProps<'span'>, 'role'> & VariantProps<typeof badge>;

export function Badge({ role, className, ...props }: Props) {
  return <span className={cn(badge({ role }), className)} {...props} />;
}
