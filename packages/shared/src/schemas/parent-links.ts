import { z } from 'zod';
import { reportCardSchema, reportCardSubjectSchema } from './report-card.js';

// ------------------------------------------------- BE-6.2 parent results links (ADR-0014)

/**
 * `GET /public/results/:token`: the published report card as printed, without anything that
 * identifies records or the student beyond their name and, when the school shows photos, their
 * photo (ADR-0023): no ids, no Admission Number (it is the answer to the optional second check,
 * Q19), no phone, address, date of birth or Student ID.
 * The class average, grade key and show flags are what the card prints for everyone.
 */
export const publicReportCardSchema = z.object({
  school: reportCardSchema.shape.school,
  term: reportCardSchema.shape.term.omit({ id: true }),
  class: z.object({ name: z.string() }),
  student: reportCardSchema.shape.student.pick({ surname: true, otherNames: true }),
  subjects: z.array(reportCardSubjectSchema.omit({ subjectId: true })),
  summary: reportCardSchema.shape.summary,
  gradeKey: reportCardSchema.shape.gradeKey,
  affective: reportCardSchema.shape.affective,
  attendance: reportCardSchema.shape.attendance,
  comments: reportCardSchema.shape.comments,
  signatures: reportCardSchema.shape.signatures,
  /** Only when the school shows photos (ADR-0023). */
  photo: reportCardSchema.shape.photo,
  show: reportCardSchema.shape.show,
  publishedAt: z.string(),
});
export type PublicReportCard = z.infer<typeof publicReportCardSchema>;

/** `POST /public/results/:token/verify` when `parentLink.requireAdmissionNumber` is on. */
export const parentLinkVerifyRequestSchema = z.object({
  admissionNumber: z.string().trim().min(1).max(50),
});
export type ParentLinkVerifyRequest = z.infer<typeof parentLinkVerifyRequestSchema>;
