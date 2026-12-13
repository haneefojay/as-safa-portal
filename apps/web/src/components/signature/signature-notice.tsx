import Link from 'next/link';
import { Notice } from '@/components/notice';

/**
 * For a class teacher with no signature on file: report cards print it under their remark, and
 * publishing waits for it (report card template, Dec 2026).
 */
export function SignatureNotice() {
  return (
    <Notice
      tone="warning"
      title="Add your signature"
      action={
        <Link
          href="/teacher/profile#signature"
          className="font-semibold text-brand-600 underline underline-offset-4"
        >
          Add your signature
        </Link>
      }
    >
      Report cards for your class print it under your remark. The school cannot publish results
      until you add it.
    </Notice>
  );
}
