import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../utils/cn';
import { Icon } from './Icon';

const mark = cva('flex shrink-0 items-center justify-center rounded-full bg-primary text-primary-fg', {
  variants: {
    size: {
      default: 'size-10 [&_svg]:size-5',
      lg: 'size-14 [&_svg]:size-7',
    },
  },
  defaultVariants: { size: 'default' },
});

interface BrandMarkProps extends VariantProps<typeof mark> {
  logo?: string | null;
  logoAlt?: string;
}

export function BrandMark({ size, logo, logoAlt = '' }: BrandMarkProps) {
  if (logo) return <img src={logo} alt={logoAlt} className={cn(mark({ size }), 'bg-surface object-contain')} />;

  return (
    <div className={mark({ size })}>
      <Icon name="calendar-check" />
    </div>
  );
}
