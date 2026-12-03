import { type ComponentScore } from '@asafa/shared';

/**
 * Everything the report card PDF needs, already computed and formatted.
 * Renderers never touch the database (ADR-0011); BE-5 builds this from published results.
 */
export interface ReportCardViewModel {
  school: {
    name: string;
    motto: string | null;
    address: string;
  };
  termLabel: string; // "First Term"
  session: string; // "2026/2027"
  student: {
    surname: string;
    otherNames: string;
    admissionNumber: string;
    className: string;
  };
  rows: ReportCardRow[];
  summary: {
    totalObtained: number;
    totalPossible: number;
    average: number;
    /** null when positions are hidden by the school setting (Q8). */
    position: { position: number; outOf: number } | null;
  };
  gradeKey: { grade: string; min: number; max: number; remark: string }[];
  comments: {
    classTeacher: string | null;
    /** undefined when the principal's comment setting is off (Q9). */
    principal?: string | null;
  };
  nextTermBegins: string | null; // "5 Jan 2027"
  generatedOn: string; // "3 Dec 2026"
}

export interface ReportCardRow {
  subject: string;
  test1: ComponentScore;
  test2: ComponentScore;
  exam: ComponentScore;
  total: number;
  grade: string;
  remark: string;
}
