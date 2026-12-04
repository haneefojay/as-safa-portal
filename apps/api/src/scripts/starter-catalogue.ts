import { type Prisma, type PrismaClient } from '../generated/prisma/client';

/**
 * Starter catalogue: common Nigerian school subjects and the three SS departments, so the Admin
 * picks from a list instead of typing everything. Nothing is attached to a class: the Admin
 * chooses each class's subjects (and each SS student's) in the portal, and can add, rename or
 * deactivate any of these. Loaded at go-live with `pnpm db:catalogue` (BE-9) and by the
 * development seed. Safe to run again: existing names and codes are left alone.
 */
export const STARTER_SUBJECTS: readonly (readonly [name: string, code: string])[] = [
  ['English Language', 'ENG'],
  ['Mathematics', 'MTH'],
  ['Basic Science', 'BSC'],
  ['Basic Technology', 'BTE'],
  ['Social Studies', 'SOS'],
  ['Civic Education', 'CIV'],
  ['Verbal Reasoning', 'VRB'],
  ['Quantitative Reasoning', 'QTR'],
  ['Phonics', 'PHN'],
  ['Handwriting', 'HWR'],
  ['Creative Arts', 'CRA'],
  ['Cultural and Creative Arts', 'CCA'],
  ['Computer Studies', 'CMP'],
  ['Physical and Health Education', 'PHE'],
  ['Agricultural Science', 'AGR'],
  ['Home Economics', 'HEC'],
  ['Business Studies', 'BUS'],
  ['Yoruba', 'YOR'],
  ['French', 'FRE'],
  ['History', 'HIS'],
  ['Physics', 'PHY'],
  ['Chemistry', 'CHM'],
  ['Biology', 'BIO'],
  ['Further Mathematics', 'FMT'],
  ['Economics', 'ECO'],
  ['Government', 'GOV'],
  ['Literature in English', 'LIT'],
  ['Geography', 'GEO'],
  ['Commerce', 'COM'],
  ['Financial Accounting', 'ACC'],
  ['Fishery', 'FSH'],
  ['Islamic Religious Studies', 'IRS'],
  ['Data Processing', 'DPR'],
  ['Technical Drawing', 'TDR'],
  ['Arabic Language', 'ARB'],
];

/** Ministry of Education department names. Departments do not drive subjects (ADR-0008). */
export const STARTER_DEPARTMENTS = ['Science', 'Business', 'Humanities'] as const;
export type StarterDepartment = (typeof STARTER_DEPARTMENTS)[number];

export async function loadStarterCatalogue(
  db: PrismaClient | Prisma.TransactionClient,
): Promise<{ subjects: number; departments: number }> {
  const subjects = await db.subject.createMany({
    data: STARTER_SUBJECTS.map(([name, code]) => ({ name, code })),
    skipDuplicates: true,
  });
  const departments = await db.department.createMany({
    data: STARTER_DEPARTMENTS.map((name) => ({ name })),
    skipDuplicates: true,
  });
  return { subjects: subjects.count, departments: departments.count };
}
