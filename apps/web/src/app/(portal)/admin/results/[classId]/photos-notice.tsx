import type { ClassReview } from '@asafa/shared';
import Link from 'next/link';
import { Notice } from '@/components/notice';
import { listName } from '@/lib/names';

/** Names listed before "and N more", so a class with no photos yet stays a short notice. */
export const PHOTOS_NOTICE_NAMES = 8;

/**
 * Students whose report card prints without a photo (ADR-0023). Only while the school shows
 * photos; never a blocker. Shown after publishing too: photos are added when a card is shown,
 * so one uploaded now appears on the published card straight away.
 */
export function PhotosNotice({
  photosShown,
  students,
}: Pick<ClassReview, 'photosShown' | 'students'>) {
  if (!photosShown) return null;
  const missing = students.filter((s) => !s.hasPhoto);
  if (missing.length === 0) return null;
  const shown = missing.slice(0, PHOTOS_NOTICE_NAMES);
  const more = missing.length - shown.length;
  return (
    <Notice
      title={
        missing.length === 1 ? '1 student has no photo' : `${missing.length} students have no photo`
      }
    >
      <p>
        Their report cards print without one. This does not stop publishing. Add a photo on the
        student’s profile and it appears on their card straight away.
      </p>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
        {shown.map((student) => (
          <li key={student.enrollmentId}>
            <Link
              href={`/admin/students/${student.studentId}`}
              className="font-semibold text-brand-600 underline underline-offset-4"
            >
              {listName(student)}
            </Link>
          </li>
        ))}
        {more > 0 ? <li>and {more} more</li> : null}
      </ul>
    </Notice>
  );
}
