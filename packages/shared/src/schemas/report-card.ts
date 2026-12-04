import { z } from 'zod';
import { classLevelSchema } from './academic.js';

// ------------------------------------------------- BE-4.4 report card view model (ADR-0010)

/** A number, `ABS` or not entered (null). */
export const componentScoreSchema = z.union([z.number().int(), z.literal('ABS'), z.null()]);

export const reportCardSubjectSchema = z.object({
  subjectId: z.uuid(),
  name: z.string(),
  test1: componentScoreSchema,
  test2: componentScoreSchema,
  exam: componentScoreSchema,
  /** Null until the subject is complete (prints as "—"). */
  total: z.number().int().nullable(),
  /** Null when incomplete or when grades are hidden by the setting. */
  grade: z.string().nullable(),
  remark: z.string().nullable(),
  /** Class average for the subject; null when hidden by the setting or nobody is complete. */
  classAverage: z.number().nullable(),
});
export type ReportCardSubject = z.infer<typeof reportCardSubjectSchema>;

/**
 * Everything a report card shows, already computed (ReportCardService.buildViewModel). The
 * portal, the PDF (BE-5) and the parent page (BE-6) all use it; published report cards are
 * stored as this payload (`ReportCardSnapshot`). Values hidden by a school setting are null.
 * No phone, address, date of birth or Student ID: only what the card prints.
 */
export const reportCardSchema = z.object({
  schemaVersion: z.literal(1),
  status: z.enum(['DRAFT', 'PUBLISHED']),
  school: z.object({
    name: z.string(),
    motto: z.string().nullable(),
    address: z.string(),
    phone: z.string().nullable(),
    logoUrl: z.string().nullable(),
  }),
  term: z.object({
    id: z.uuid(),
    name: z.string(),
    sessionName: z.string(),
    /** `YYYY-MM-DD` or null. */
    nextTermBegins: z.string().nullable(),
  }),
  class: z.object({ id: z.uuid(), name: z.string(), level: classLevelSchema }),
  student: z.object({
    enrollmentId: z.uuid(),
    surname: z.string(),
    otherNames: z.string(),
    admissionNumber: z.string(),
  }),
  subjects: z.array(reportCardSubjectSchema),
  summary: z.object({
    subjectsOffered: z.number().int(),
    subjectsComplete: z.number().int(),
    /** Sum of complete subject totals. */
    totalObtained: z.number().int(),
    totalPossible: z.number().int(),
    /** Mean of complete subject totals (2 dp). */
    average: z.number().nullable(),
    /** Null when hidden by the setting or the student has an incomplete subject. */
    position: z.number().int().nullable(),
    /** Number of students in the class. */
    outOf: z.number().int(),
    complete: z.boolean(),
  }),
  gradeKey: z.array(
    z.object({
      grade: z.string(),
      minScore: z.number().int(),
      maxScore: z.number().int(),
      remark: z.string(),
    }),
  ),
  comments: z.object({
    classTeacher: z.string().nullable(),
    /** Null unless `reportCard.showPrincipalComment` is on. */
    principal: z.string().nullable(),
  }),
  show: z.object({
    position: z.boolean(),
    classAverage: z.boolean(),
    grade: z.boolean(),
    principalComment: z.boolean(),
  }),
  /** ISO time the card was computed (for a published card: when it was published). */
  generatedAt: z.string(),
  publication: z.object({ version: z.number().int(), publishedAt: z.string() }).nullable(),
});
export type ReportCard = z.infer<typeof reportCardSchema>;

/** `GET /me/results` (BE-4.6): terms with published results, newest first. */
export const myResultsSchema = z.object({
  items: z.array(
    z.object({
      termId: z.uuid(),
      termName: z.string(),
      sessionName: z.string(),
      className: z.string(),
      publishedAt: z.iso.datetime(),
    }),
  ),
});
export type MyResults = z.infer<typeof myResultsSchema>;
