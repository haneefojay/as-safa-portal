import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { normaliseLoginId, type Role } from '@asafa/shared';
import { type PrismaService } from '../../src/infra/prisma/prisma.service';
import { hashPassword } from '../../src/modules/auth/password-hashing';
import { SAMPLE_SIGNATURE_PNG_BASE64 } from '../../src/modules/report-cards/render/sample-signatures';
import { HEAD_SIGNATURE_KEY } from '../../src/modules/signatures/signatures.service';

export const TEST_PASSWORD = 'Plantain-Moi-Moi-9';

let counter = 0;
const next = () => (counter += 1);

export interface TestUser {
  id: string;
  role: Role;
  loginId: string;
  password: string;
}

/** A user of any role, ready to log in (mustChangePassword false unless asked). */
export async function createUser(
  prisma: PrismaService,
  options: {
    role: Role;
    loginId?: string;
    password?: string;
    mustChangePassword?: boolean;
    status?: 'ACTIVE' | 'REVOKED';
    displayName?: string;
  },
): Promise<TestUser> {
  const password = options.password ?? TEST_PASSWORD;
  const loginId = normaliseLoginId(options.loginId ?? `${options.role}-${next()}`);
  const user = await prisma.user.create({
    data: {
      role: options.role,
      loginId,
      passwordHash: await hashPassword(password),
      mustChangePassword: options.mustChangePassword ?? false,
      status: options.status ?? 'ACTIVE',
      displayName: options.displayName ?? `Test ${options.role.toLowerCase()} ${counter}`,
    },
  });
  return { id: user.id, role: user.role, loginId, password };
}

/** A student user with its profile (BE-1.4 fields). */
export async function createStudentUser(
  prisma: PrismaService,
  overrides: {
    admissionNumber?: string;
    firstName?: string;
    lastName?: string;
    /** E.164; default `+2348031234567` (every student shares it unless given). */
    parentPhone?: string;
    status?: 'ACTIVE' | 'GRADUATED' | 'WITHDRAWN';
  } = {},
): Promise<TestUser & { studentId: string }> {
  const n = next();
  const admissionNumber = normaliseLoginId(overrides.admissionNumber ?? `ASA/T/${n}`);
  const firstName = overrides.firstName ?? 'Aisha';
  const lastName = overrides.lastName ?? `Bello${n}`;
  const user = await createUser(prisma, {
    role: 'STUDENT',
    loginId: admissionNumber,
    displayName: `${firstName} ${lastName}`,
  });
  const student = await prisma.student.create({
    data: {
      userId: user.id,
      studentNumber: `STU${n}`,
      admissionNumber,
      firstName,
      lastName,
      dateOfBirth: new Date('2014-05-01'),
      parentPhone: overrides.parentPhone ?? '+2348031234567',
      status: overrides.status ?? 'ACTIVE',
      homeAddress: '12 Lagos-Badagry Expressway, Agbara',
      stateOfOrigin: 'Ogun',
    },
  });
  return { ...user, studentId: student.id };
}

/** A teacher user with its profile (BE-1.5 fields). */
export async function createTeacherUser(
  prisma: PrismaService,
  overrides: { teacherNumber?: string; phone?: string; signature?: boolean } = {},
): Promise<TestUser & { teacherId: string }> {
  const n = next();
  const user = await createUser(prisma, {
    role: 'TEACHER',
    loginId: overrides.teacherNumber ?? `T${n}`,
    displayName: `Musa Adebayo${n}`,
  });
  const teacher = await prisma.teacher.create({
    data: {
      userId: user.id,
      firstName: 'Musa',
      lastName: `Adebayo${n}`,
      phone: overrides.phone ?? `+234803${String(1000000 + n).slice(-7)}`,
      ...(overrides.signature === false ? {} : sampleSignature()),
    },
  });
  return { ...user, teacherId: teacher.id };
}

// ------------------------------------------------------- report card template (Dec 2026)

/** Writes the sample signature PNG to test storage once; returns its storage key. */
function sampleSignatureKey(): string {
  const key = 'private/signatures/00000000-0000-4000-8000-0000000051a9.png';
  const path = join(resolve(process.env.STORAGE_DIR ?? './tmp/test-storage'), key);
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, Buffer.from(SAMPLE_SIGNATURE_PNG_BASE64[0], 'base64'));
  return key;
}

/** Teachers sign report cards; fixtures give every teacher one unless asked not to. */
export function sampleSignature(): { signatureKey: string; signatureUpdatedAt: Date } {
  return { signatureKey: sampleSignatureKey(), signatureUpdatedAt: new Date() };
}

/** The head of school's signature (Settings). `createSession` sets it, so publishing works. */
export async function setHeadSignature(prisma: PrismaService, on = true): Promise<void> {
  if (!on) {
    await prisma.schoolSetting.deleteMany({ where: { key: HEAD_SIGNATURE_KEY } });
    return;
  }
  const value = sampleSignatureKey();
  await prisma.schoolSetting.upsert({
    where: { key: HEAD_SIGNATURE_KEY },
    create: { key: HEAD_SIGNATURE_KEY, value },
    update: { value },
  });
}

export const FULL_CONDUCT = {
  daysPresent: 55,
  punctuality: 8,
  neatness: 8,
  honesty: 9,
  cooperation: 8,
  attentiveness: 7,
  leadership: 7,
  conductAt: new Date('2026-12-01T09:00:00Z'),
} as const;

/**
 * Affective domain and attendance for students, as the class teacher would enter them (publish
 * needs them). Keeps any comment already there.
 */
export async function fillConduct(
  prisma: PrismaService,
  termId: string,
  enrollmentIds: readonly string[],
): Promise<void> {
  for (const enrollmentId of enrollmentIds) {
    await prisma.termComment.upsert({
      where: { enrollmentId_termId: { enrollmentId, termId } },
      create: { enrollmentId, termId, ...FULL_CONDUCT },
      update: FULL_CONDUCT,
    });
  }
}

/** Every enrollment of a class in the term's session. */
export async function fillClassConduct(
  prisma: PrismaService,
  classId: string,
  termId: string,
): Promise<void> {
  const term = await prisma.term.findUniqueOrThrow({ where: { id: termId } });
  const rows = await prisma.enrollment.findMany({
    where: { classId, sessionId: term.sessionId },
    select: { id: true },
  });
  await fillConduct(
    prisma,
    termId,
    rows.map((r) => r.id),
  );
}

// ------------------------------------------------------------------ academic structure (BE-2)

const day = (value: string) => new Date(`${value}T00:00:00Z`);

/** A session with its three terms. `current: true` also makes First Term the active term. */
export async function createSession(
  prisma: PrismaService,
  options: { name?: string; startYear?: number; current?: boolean } = {},
): Promise<{ id: string; name: string; termIds: [string, string, string] }> {
  const startYear = options.startYear ?? 2026;
  const name = options.name ?? `${startYear}/${startYear + 1}`;
  const session = await prisma.academicSession.create({
    data: {
      name,
      startDate: day(`${startYear}-09-01`),
      endDate: day(`${startYear + 1}-07-31`),
      status: options.current ? 'CURRENT' : 'UPCOMING',
      terms: {
        create: [
          {
            number: 1,
            name: 'First Term',
            startDate: day(`${startYear}-09-07`),
            endDate: day(`${startYear}-12-11`),
            nextTermBegins: day(`${startYear + 1}-01-04`),
            daysOpened: 60,
            isActive: options.current ?? false,
          },
          { number: 2, name: 'Second Term', daysOpened: 60 },
          { number: 3, name: 'Third Term', daysOpened: 60 },
        ],
      },
    },
    include: { terms: { orderBy: { number: 'asc' } } },
  });
  await setHeadSignature(prisma);
  const [t1, t2, t3] = session.terms.map((t) => t.id);
  return { id: session.id, name, termIds: [t1!, t2!, t3!] };
}

export async function createClass(
  prisma: PrismaService,
  options: {
    name?: string;
    level?: 'EARLY_YEARS' | 'PRIMARY' | 'JSS' | 'SSS';
    sortOrder?: number;
  } = {},
): Promise<{ id: string; name: string }> {
  const n = next();
  const row = await prisma.schoolClass.create({
    data: {
      name: options.name ?? `Class ${n}`,
      level: options.level ?? 'JSS',
      sortOrder: options.sortOrder ?? n,
    },
  });
  return { id: row.id, name: row.name };
}

export async function createSubject(
  prisma: PrismaService,
  name?: string,
): Promise<{ id: string; name: string }> {
  const row = await prisma.subject.create({ data: { name: name ?? `Subject ${next()}` } });
  return { id: row.id, name: row.name };
}

export async function createDepartment(
  prisma: PrismaService,
  name?: string,
): Promise<{ id: string; name: string }> {
  const row = await prisma.department.create({ data: { name: name ?? `Department ${next()}` } });
  return { id: row.id, name: row.name };
}

/** Attaches subjects to a class for a session, in the order given. */
export async function addClassSubjects(
  prisma: PrismaService,
  classId: string,
  sessionId: string,
  subjectIds: string[],
): Promise<void> {
  await prisma.classSubject.createMany({
    data: subjectIds.map((subjectId, index) => ({
      classId,
      sessionId,
      subjectId,
      sortOrder: index + 1,
    })),
  });
}

export async function enroll(
  prisma: PrismaService,
  options: { studentId: string; sessionId: string; classId: string; departmentId?: string },
): Promise<string> {
  const row = await prisma.enrollment.create({
    data: { ...options, departmentId: options.departmentId ?? null },
  });
  return row.id;
}

/** The minimum for creating students: a current session and one JSS class. */
export async function createSchoolBasics(prisma: PrismaService) {
  const session = await createSession(prisma, { current: true });
  const jss1 = await createClass(prisma, { name: 'JSS1', level: 'JSS', sortOrder: 10 });
  return { session, jss1 };
}

/** An active teaching assignment (BE-2.3) for (teacher, class, subject, session). */
export async function createTeachingAssignment(
  prisma: PrismaService,
  options: { teacherId: string; classId: string; subjectId: string; sessionId: string },
): Promise<string> {
  const row = await prisma.teachingAssignment.create({ data: options });
  return row.id;
}

/** An active class teacher role (BE-2.3) for (teacher, class, session). */
export async function createClassTeacher(
  prisma: PrismaService,
  options: { teacherId: string; classId: string; sessionId: string },
): Promise<string> {
  const row = await prisma.classTeacherAssignment.create({ data: options });
  return row.id;
}

/** SS students choose their subjects (BE-2.4). */
export async function chooseSubjects(
  prisma: PrismaService,
  enrollmentId: string,
  subjectIds: string[],
): Promise<void> {
  await prisma.studentSubject.createMany({
    data: subjectIds.map((subjectId) => ({ enrollmentId, subjectId })),
  });
}

/**
 * A new teacher, with a signature, made class teacher of the class for the session: publishing
 * needs one (report card template, Dec 2026).
 */
export async function createSignedClassTeacher(
  prisma: PrismaService,
  options: { classId: string; sessionId: string },
): Promise<{ teacherId: string; assignmentId: string; user: TestUser }> {
  const user = await createTeacherUser(prisma);
  const assignmentId = await createClassTeacher(prisma, { teacherId: user.teacherId, ...options });
  return { teacherId: user.teacherId, assignmentId, user };
}
