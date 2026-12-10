import type { PublicSchool } from '@asafa/shared';
import { cn } from '@/lib/utils';
import { Crest } from './crest';

/** What a shell needs to show the school: its name and the logo uploaded in Settings (FE-4.5). */
export type SchoolBrand = Pick<PublicSchool, 'name' | 'logoUrl'> | null;

/**
 * The school's uploaded logo, or the built-in crest until one is uploaded. `className` sets the
 * height (and a maximum width, so a wide logo cannot push the name or the shell's edge); the image
 * keeps its proportions inside that box.
 */
export function SchoolLogo({
  logoUrl,
  className,
  title,
}: {
  logoUrl: string | null | undefined;
  className?: string;
  /** Accessible name. Leave out when the school name is written next to the logo. */
  title?: string;
}) {
  if (!logoUrl) return <Crest className={className} title={title} />;
  return (
    // A small public file the school uploads; next/image adds nothing at this size.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logoUrl}
      alt={title ?? ''}
      className={cn('h-10 w-auto shrink-0 object-contain', className)}
    />
  );
}
