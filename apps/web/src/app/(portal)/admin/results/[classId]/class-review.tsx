'use client';

import {
  formatPhoneForDisplay,
  type Publication,
  type PublishBlocker,
  type PublishBlockerCode,
} from '@asafa/shared';
import { Eye, Phone } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { HowItWorks } from '@/components/how-it-works';
import { CommentsEditor } from '@/components/comments/comments-editor';
import { Notice } from '@/components/notice';
import { PageHeader } from '@/components/page-header';
import { ProgressBar } from '@/components/progress-bar';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardLabel } from '@/components/ui/card';
import { toast } from '@/components/ui/sonner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatDateTime } from '@/lib/dates';
import { publicationSmsLine } from '@/lib/sms';
import { fullName, listName } from '@/lib/names';
import { formatAverage, formatPosition } from '@/lib/results';
import { cn } from '@/lib/utils';
import { PublishClassDialog, UnpublishDialog } from '../publish-dialogs';
import { EditWindowCard } from './edit-window-card';
import { PhotosNotice } from './photos-notice';
import { ReportCardsCard } from './report-cards-card';
import { SmsCard } from './sms-card';
import type { ReviewData } from './page';

/** Parent texts of the current version (BE-6.3), linking to the class SMS panel. */
function PublicationSmsLine({ publication }: { publication: Publication }) {
  if (!publication.sms) return null;
  const line = publicationSmsLine(publication.sms);
  return (
    <p className="mt-1">
      {line ? `Parent texts: ${line}. ` : 'No parent texts for this version. '}
      {line ? (
        <a
          href="#parent-texts"
          className="font-semibold text-brand-700 underline underline-offset-4"
        >
          See texts
        </a>
      ) : null}
    </p>
  );
}

function PublicationNotice({ publication }: { publication: Publication }) {
  if (publication.status === 'PUBLISHED' && publication.publishedAt) {
    return (
      <Notice
        tone="success"
        title={`Published by ${publication.publishedBy?.name ?? 'an Admin'} on ${formatDateTime(publication.publishedAt)}`}
      >
        <p>
          {publication.version > 1 ? `Version ${publication.version}. ` : ''}
          Students can see their report cards. Teachers cannot change scores or comments until the
          results are unpublished.
        </p>
        {publication.forced && publication.forceReason ? (
          <p className="mt-1">Published with missing items: {publication.forceReason}</p>
        ) : null}
        <PublicationSmsLine publication={publication} />
      </Notice>
    );
  }
  if (publication.version > 0 && publication.unpublishedAt) {
    return (
      <Notice
        tone="warning"
        title={`Unpublished by ${publication.unpublishedBy?.name ?? 'an Admin'} on ${formatDateTime(publication.unpublishedAt)}`}
      >
        {publication.unpublishReason ? <p>Reason: {publication.unpublishReason}</p> : null}
        <p>Teachers can correct scores and comments. Publish again when they are done.</p>
      </Notice>
    );
  }
  return null;
}

/** Where an Admin fixes each class-level publish blocker (report card template, Dec 2026). */
function blockerFix(code: PublishBlockerCode, classId: string): { href: string; label: string } {
  switch (code) {
    case 'DAYS_OPENED_MISSING':
      return { href: '/admin/academics/sessions', label: 'Set days school opened' };
    case 'NO_CLASS_TEACHER':
      return {
        href: `/admin/academics/classes/${classId}?tab=teachers`,
        label: 'Assign a class teacher',
      };
    case 'CLASS_TEACHER_SIGNATURE_MISSING':
      return {
        href: `/admin/academics/classes/${classId}?tab=teachers`,
        label: 'See the class teacher',
      };
    case 'HEAD_SIGNATURE_MISSING':
      return { href: '/admin/settings?tab=report-card', label: 'Add the signature' };
    case 'DAYS_PRESENT_EXCEED_OPENED':
      return { href: '/admin/academics/sessions', label: 'Check days school opened' };
  }
}

function BlockersNotice({ blockers, classId }: { blockers: PublishBlocker[]; classId: string }) {
  if (blockers.length === 0) return null;
  return (
    <Notice
      tone="warning"
      title={
        blockers.length === 1
          ? 'One thing to fix before publishing'
          : `${blockers.length} things to fix before publishing`
      }
    >
      <ul className="grid gap-1.5">
        {blockers.map((blocker) => (
          <li key={blocker.code}>
            {blocker.message}{' '}
            <Link
              href={blockerFix(blocker.code, classId).href}
              className="font-semibold text-brand-600 underline underline-offset-4"
            >
              {blockerFix(blocker.code, classId).label}
            </Link>
          </li>
        ))}
      </ul>
    </Notice>
  );
}

/**
 * FE-4.3 class review and FE-4.4 publish. What is missing per subject (with the teacher's
 * number to call), per student, class-level blockers, the head's remarks, previews, and the
 * publish or unpublish action.
 */
export function ClassReview({
  data,
  termQuery,
  breadcrumb,
}: {
  data: ReviewData;
  termQuery: string;
  breadcrumb: React.ReactNode;
}) {
  const { review, publication, comments, bank } = data;
  const router = useRouter();
  const [publishOpen, setPublishOpen] = React.useState(false);
  const [unpublishOpen, setUnpublishOpen] = React.useState(false);
  const published = publication.status === 'PUBLISHED';
  const firstStudent = review.students[0];
  const previewHref = (enrollmentId: string) =>
    `/admin/results/${review.classId}/students/${enrollmentId}${termQuery}`;
  const term = `${review.term.name}, ${review.term.sessionName}`;

  const onPublished = (next: Publication) => {
    toast.success(`Published ${next.className} ${next.term.name} results.`);
    router.refresh();
  };
  const onUnpublished = (next: Publication) => {
    toast.success(`Unpublished ${next.className} ${next.term.name} results.`);
    router.refresh();
  };

  return (
    <>
      <PageHeader
        title={review.className}
        description={term}
        context={breadcrumb}
        actions={
          <>
            {firstStudent ? (
              <Button asChild variant="secondary">
                <Link href={previewHref(firstStudent.enrollmentId)}>
                  <Eye aria-hidden="true" />
                  Preview report cards
                </Link>
              </Button>
            ) : null}
            {published ? (
              <Button variant="destructive" onClick={() => setUnpublishOpen(true)}>
                Unpublish results
              </Button>
            ) : review.students.length > 0 ? (
              <Button disabled={review.blockers.length > 0} onClick={() => setPublishOpen(true)}>
                {publication.version > 0 ? 'Publish again' : 'Publish results'}
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-4">
        <HowItWorks title="How publishing works">
          <ul>
            <li>
              Publishing needs every score, the class teacher’s comment, attendance and ratings for
              every student. Anything missing is listed below, with who to ask.
            </li>
            <li>
              When you publish, students can see their report cards straight away and teachers can
              no longer change scores.
            </li>
            <li>
              Tick <strong>Text parents</strong> to send each parent one text with a link to their
              child’s results. The dialog shows how many texts and SMS units before anything is
              sent.
            </li>
            <li>
              To correct a mistake: <strong>Unpublish</strong> (with a reason), let the teacher fix
              it, then <strong>Publish again</strong>. Only parents whose child’s results changed
              are texted again.
            </li>
          </ul>
        </HowItWorks>
        <PublicationNotice publication={publication} />
        {published ? null : <BlockersNotice blockers={review.blockers} classId={review.classId} />}
        <PhotosNotice photosShown={review.photosShown} students={review.students} />

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div className="grid gap-1">
              <CardLabel>Progress</CardLabel>
              <CardDescription>
                {review.readyToPublish
                  ? 'Every score, comment and rating is in. Ready to publish.'
                  : `${review.students.length} students. Publishing needs every score, a class teacher comment, attendance and the affective domain.`}
              </CardDescription>
            </div>
            <StatusBadge status={review.status} />
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1">
              <p className="text-small text-ink-600">
                Scores entered{' '}
                <span className="tabular-nums">
                  ({review.scores.complete} of {review.scores.total})
                </span>
              </p>
              <ProgressBar percent={review.scores.percent} label="Scores entered" />
            </div>
            <div className="grid gap-1">
              <p className="text-small text-ink-600">
                Class teacher comments{' '}
                <span className="tabular-nums">
                  ({review.comments.complete} of {review.comments.total})
                </span>
              </p>
              <ProgressBar percent={review.comments.percent} label="Class teacher comments" />
            </div>
            <div className="grid gap-1">
              <p className="text-small text-ink-600">
                Attendance and ratings{' '}
                <span className="tabular-nums">
                  ({review.conduct.complete} of {review.conduct.total})
                </span>
              </p>
              <ProgressBar percent={review.conduct.percent} label="Attendance and ratings" />
            </div>
          </CardContent>
        </Card>

        <ReportCardsCard
          classId={review.classId}
          termId={review.term.id}
          className={review.className}
          term={term}
          studentCount={review.students.length}
          broadsheetHref={`/admin/results/${review.classId}/broadsheet${termQuery}`}
        />

        <SmsCard publication={publication} classId={review.classId} termId={review.term.id} />

        {!review.term.isActive && !published ? (
          <EditWindowCard
            classId={review.classId}
            termId={review.term.id}
            termName={review.term.name}
            editableUntil={publication.editableUntil}
          />
        ) : null}

        <Tabs defaultValue="subjects">
          <TabsList>
            <TabsTrigger value="subjects">Subjects</TabsTrigger>
            <TabsTrigger value="students">Students</TabsTrigger>
            <TabsTrigger value="principal">{comments.headTitle}’s remarks</TabsTrigger>
          </TabsList>

          <TabsContent value="subjects">
            <ul className="grid gap-3">
              {review.subjects.map((subject) => {
                const done = subject.total > 0 && subject.entered === subject.total;
                return (
                  <li key={subject.subjectId}>
                    <Card className="grid gap-3 p-4 sm:grid-cols-[1fr_14rem] sm:items-center sm:p-5">
                      <div className="min-w-0">
                        <p className="font-semibold text-ink-900">{subject.name}</p>
                        {subject.teacher ? (
                          <p className="flex flex-wrap items-center gap-x-3 text-small text-ink-600">
                            {subject.teacher.name}
                            <a
                              href={`tel:${subject.teacher.phone}`}
                              className="inline-flex min-h-11 items-center gap-1 font-semibold text-brand-600 hover:underline pointer-fine:min-h-0"
                            >
                              <Phone aria-hidden="true" className="size-3.5" />
                              {formatPhoneForDisplay(subject.teacher.phone)}
                            </a>
                          </p>
                        ) : (
                          <p className="text-small font-semibold text-warning-600">
                            No teacher assigned
                          </p>
                        )}
                      </div>
                      <div className="grid gap-1">
                        <p
                          className={cn(
                            'text-small tabular-nums',
                            done ? 'font-semibold text-success-600' : 'text-ink-600',
                          )}
                        >
                          {subject.entered} of {subject.total} entered
                        </p>
                        <ProgressBar
                          percent={subject.total ? (subject.entered / subject.total) * 100 : 0}
                          label={`${subject.name} scores entered`}
                        />
                      </div>
                      {subject.missing.length > 0 ? (
                        <details className="sm:col-span-2">
                          <summary className="cursor-pointer text-small font-semibold text-brand-600">
                            {subject.missing.length} missing
                          </summary>
                          <ul className="mt-2 grid gap-0.5 text-small text-ink-900 sm:grid-cols-2">
                            {subject.missing.map((student) => (
                              <li key={student.enrollmentId}>
                                {listName(student)}{' '}
                                <span className="text-ink-600 tabular-nums">
                                  {student.admissionNumber}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : null}
                    </Card>
                  </li>
                );
              })}
            </ul>
          </TabsContent>

          <TabsContent value="students">
            <Card className="overflow-hidden">
              <ul className="divide-y divide-line">
                {review.students.map((student) => (
                  <li
                    key={student.enrollmentId}
                    className="relative grid gap-1 px-4 py-3 hover:bg-subtle sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-6 sm:px-5"
                  >
                    <div className="min-w-0">
                      <Link
                        href={previewHref(student.enrollmentId)}
                        className="font-semibold text-ink-900 after:absolute after:inset-0 hover:underline"
                        aria-label={`Report card for ${fullName(student)}`}
                      >
                        {listName(student)}
                      </Link>
                      <p className="text-small text-ink-600">
                        {student.complete ? (
                          <span className="font-semibold text-success-600">Complete</span>
                        ) : (
                          <span className="text-warning-600">
                            Missing:{' '}
                            {[
                              ...student.missingSubjects,
                              ...(student.missingComment ? ['class teacher comment'] : []),
                              ...(student.missingConduct ? ['attendance and ratings'] : []),
                            ].join(', ')}
                          </span>
                        )}
                      </p>
                    </div>
                    <p className="text-small text-ink-600 tabular-nums">
                      Average{' '}
                      <span className="font-semibold text-ink-900">
                        {student.average === null ? '—' : formatAverage(student.average)}
                      </span>
                    </p>
                    <p className="text-small text-ink-600 tabular-nums">
                      Position{' '}
                      <span className="font-semibold text-ink-900">
                        {formatPosition(student.position)}
                      </span>
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          </TabsContent>

          <TabsContent value="principal">
            <CommentsEditor data={comments} kind="principal" bank={bank} />
          </TabsContent>
        </Tabs>
      </div>

      <PublishClassDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        classId={review.classId}
        className={review.className}
        termId={review.term.id}
        termName={review.term.name}
        students={review.students.length}
        republish={publication.version > 0}
        onPublished={onPublished}
      />
      <UnpublishDialog
        open={unpublishOpen}
        onOpenChange={setUnpublishOpen}
        classId={review.classId}
        className={review.className}
        termId={review.term.id}
        termName={review.term.name}
        onUnpublished={onUnpublished}
      />
    </>
  );
}
