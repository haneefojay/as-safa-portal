import Link from 'next/link';

/**
 * The way back from a class's comments, attendance or a score sheet: to the class page (with
 * the class name once it is known), or to Home for a past term reopened for corrections, since
 * those are listed on Home and the class page shows this session only.
 */
export function TeacherBackLink({
  classId,
  className,
  pastTerm,
}: {
  classId: string;
  className?: string;
  pastTerm: boolean;
}) {
  const [href, label] = pastTerm
    ? ['/teacher', 'Home']
    : className
      ? [`/teacher/classes/${classId}`, className]
      : ['/teacher/classes', 'Classes'];
  return (
    <Link href={href} className="font-semibold text-brand-600 hover:underline">
      {label}
    </Link>
  );
}
