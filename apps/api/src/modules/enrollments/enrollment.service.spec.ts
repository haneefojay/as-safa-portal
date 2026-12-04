import { type PrismaService } from '../../infra/prisma/prisma.service';
import { type AcademicService } from '../academic/academic.service';
import { type AuditService } from '../audit/audit.service';
import { type PolicyService } from '../auth/policy.service';
import { type ResultsLookup } from '../results/results-lookup';
import { EnrollmentService } from './enrollment.service';

/**
 * `subjectsOffered` is what score sheets, results and report cards rely on (BE-2.4), so it is
 * pinned here against a tiny in-memory stand-in for the Prisma calls it makes.
 */
const subjects = {
  eng: { id: 'eng', name: 'English', code: 'ENG', isActive: true },
  mth: { id: 'mth', name: 'Mathematics', code: null, isActive: true },
  agr: { id: 'agr', name: 'Agricultural Science', code: null, isActive: true },
  fsh: { id: 'fsh', name: 'Fishery', code: null, isActive: false },
};

function fakeDb(level: 'JSS' | 'SSS', chosen: string[]) {
  const classSubjects = [
    { subjectId: 'mth', sortOrder: 2, subject: subjects.mth },
    { subjectId: 'eng', sortOrder: 1, subject: subjects.eng },
    { subjectId: 'agr', sortOrder: 3, subject: subjects.agr },
    { subjectId: 'fsh', sortOrder: 4, subject: subjects.fsh },
  ].sort((a, b) => a.sortOrder - b.sortOrder);
  return {
    enrollment: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'e1',
        classId: 'c1',
        sessionId: 's1',
        schoolClass: { level },
        subjects: chosen.map((subjectId) => ({ subjectId })),
      }),
    },
    classSubject: { findMany: jest.fn().mockResolvedValue(classSubjects) },
    subjectGroupMember: {
      findMany: jest.fn().mockResolvedValue([
        { subjectId: 'agr', groupId: 'g1' },
        { subjectId: 'fsh', groupId: 'g1' },
      ]),
    },
    subjectGroup: { findMany: jest.fn().mockResolvedValue([]) },
  };
}

function service(db: object) {
  return new EnrollmentService(
    db as unknown as PrismaService,
    {} as AcademicService,
    {} as AuditService,
    {} as ResultsLookup,
    {} as PolicyService,
  );
}

describe('EnrollmentService.subjectsOffered', () => {
  it('non-SS: every class subject, in report card order, chosen rows ignored', async () => {
    const db = fakeDb('JSS', ['agr']);
    const offered = await service(db).subjectsOffered('e1');
    expect(offered.map((s) => s.subjectId)).toEqual(['eng', 'mth', 'agr', 'fsh']);
  });

  it('SS: only the chosen subjects, in class order, with their group', async () => {
    const db = fakeDb('SSS', ['agr', 'eng']);
    const offered = await service(db).subjectsOffered('e1');
    expect(offered).toEqual([
      { subjectId: 'eng', name: 'English', code: 'ENG', sortOrder: 1, groupId: null },
      { subjectId: 'agr', name: 'Agricultural Science', code: null, sortOrder: 3, groupId: 'g1' },
    ]);
  });

  it('keeps a subject deactivated in the catalogue later (history stays correct)', async () => {
    const db = fakeDb('SSS', ['fsh']);
    expect((await service(db).subjectsOffered('e1')).map((s) => s.subjectId)).toEqual(['fsh']);
  });

  it('SS with nothing chosen offers nothing', async () => {
    expect(await service(fakeDb('SSS', [])).subjectsOffered('e1')).toEqual([]);
  });

  it('unknown enrollment is not found', async () => {
    const db = fakeDb('JSS', []);
    db.enrollment.findUnique.mockResolvedValue(null);
    await expect(service(db).subjectsOffered('nope')).rejects.toMatchObject({ status: 404 });
  });
});
