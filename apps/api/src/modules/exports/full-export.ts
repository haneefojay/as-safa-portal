import ExcelJS from 'exceljs';
import { zipSync } from 'fflate';
import {
  computeTotal,
  formatDisplayDate,
  formatPhoneForDisplay,
  gradeFor,
  type GradeBand,
  isComplete,
  toScoreRow,
} from '@asafa/shared';
import { type ClassLevel, type PrismaClient } from '../../generated/prisma/client';
import { safeFileName } from '../../common/http/file-response';
import { type FileStorage } from '../../infra/file-storage/file-storage.service';

/**
 * BE-9.3 full data export: the school's data as Excel workbooks in one zip, so the school can
 * leave with it (NDPA, docs/security/security-and-data-protection.md). Values only, no formulas.
 *
 * Never included: password hashes, sessions, parent-link tokens or hashes, SMS message bodies,
 * idempotency keys, import staging, photos and signatures (files, not data). The column lists
 * below are the contract: the e2e test asserts every header row against them.
 */

/** Queue `exports` job names (ADR-0003). */
export const EXPORT_JOBS = { FULL: 'exports.full' } as const;

export interface FullExportJobData {
  requestedById: string;
  fileName: string;
}

export interface FullExportProgress {
  done: number;
  total: number;
}

/** `tmp/exports/<jobId>.zip`; deleted after 24 hours by maintenance (ADR-0018). */
export function fullExportKey(jobId: string): string {
  return `tmp/exports/${jobId}.zip`;
}

/** `As-Safa_data_export_2026-12-15.zip` */
export function fullExportFileName(schoolName: string, now: Date): string {
  return safeFileName([schoolName, 'data export', lagosDate(now)], 'zip');
}

export const EXPORT_COLUMNS = {
  students: [
    'Student ID',
    'Admission Number',
    'Surname',
    'First name',
    'Middle name',
    'Date of birth',
    'Parent phone',
    'Home address',
    'State of origin',
    'Day or boarding',
    'Student status',
    'Current class',
    'Current session',
    'Login ID',
    'Account status',
    'Added on',
  ],
  teachers: [
    'Teacher ID',
    'Surname',
    'First name',
    'Phone',
    'Teacher status',
    'Account status',
    'Added on',
  ],
  admins: ['Username', 'Name', 'Role', 'Account status', 'Added on'],
  classes: ['Class', 'Level', 'Order', 'Active'],
  subjects: ['Subject', 'Code', 'Active'],
  departments: ['Department'],
  classSubjects: ['Session', 'Class', 'Subject'],
  subjectGroups: ['Session', 'Class', 'Group', 'Subjects (choose one)'],
  teachingAssignments: ['Session', 'Class', 'Subject', 'Teacher ID', 'Teacher', 'From', 'To'],
  classTeachers: ['Session', 'Class', 'Teacher ID', 'Teacher', 'From', 'To'],
  enrollments: [
    'Admission Number',
    'Student ID',
    'Name',
    'Class',
    'Department',
    'Enrollment status',
    'Subjects taken',
    'End-of-session outcome',
    'Next class',
  ],
  results: [
    'Admission Number',
    'Name',
    'Subject',
    'Test 1 (20)',
    'Test 2 (20)',
    'Exam (60)',
    'Total (100)',
    'Grade',
    'Complete',
  ],
  comments: [
    'Session',
    'Term',
    'Class',
    'Admission Number',
    'Name',
    "Class teacher's comment",
    "Head's remark",
    'Days school opened',
    'Days present',
    'Days absent',
    'Punctuality',
    'Neatness',
    'Honesty',
    'Cooperation',
    'Attentiveness',
    'Leadership',
  ],
  publications: [
    'Session',
    'Term',
    'Class',
    'Status',
    'Times published',
    'Last published',
    'Published by',
    'Published with items missing',
    'Reason given',
    'Last unpublished',
    'Unpublished by',
    'Unpublish reason',
  ],
} as const satisfies Record<string, readonly string[]>;

type Cell = string | number | null;

// ------------------------------------------------------------------ formatting

const LAGOS_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Lagos',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** `2026-12-15` in Africa/Lagos. */
function lagosDate(at: Date): string {
  return LAGOS_DATE.format(at);
}

/** `2 Dec 2026` for a calendar date stored as `@db.Date`. */
function day(value: Date | null | undefined): string | null {
  return value ? formatDisplayDate(value.toISOString().slice(0, 10)) : null;
}

/** `2 Dec 2026` for a moment, in Africa/Lagos. */
function when(value: Date | null | undefined): string | null {
  return value ? formatDisplayDate(lagosDate(value)) : null;
}

function title(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ');
}

function fullName(p: { lastName: string; firstName: string; middleName?: string | null }): string {
  return [p.lastName, p.firstName, p.middleName].filter(Boolean).join(' ');
}

function phone(value: string): string {
  try {
    return formatPhoneForDisplay(value);
  } catch {
    return value;
  }
}

function userName(user: { displayName: string | null; loginId: string } | null): string | null {
  return user ? (user.displayName ?? user.loginId) : null;
}

/** Excel sheet names: at most 31 characters, none of `[]:*?/\`, unique within the workbook. */
function sheetName(wanted: string, taken: Set<string>): string {
  const base = wanted.replace(/[[\]:*?/\\]/g, '-').slice(0, 31) || 'Sheet';
  let name = base;
  for (let i = 2; taken.has(name.toLowerCase()); i += 1) {
    const suffix = ` (${i})`;
    name = base.slice(0, 31 - suffix.length) + suffix;
  }
  taken.add(name.toLowerCase());
  return name;
}

// ------------------------------------------------------------------ workbooks

class Book {
  private readonly workbook = new ExcelJS.Workbook();
  private readonly names = new Set<string>();

  constructor(creator: string) {
    this.workbook.creator = creator;
  }

  sheet(name: string, columns: readonly string[], rows: readonly Cell[][]): void {
    const ws = this.workbook.addWorksheet(sheetName(name, this.names), {
      views: [{ state: 'frozen', ySplit: 1 }],
    });
    ws.addRow([...columns]).font = { bold: true };
    for (const row of rows) ws.addRow(row);
    columns.forEach((header, i) => {
      const longest = Math.max(
        header.length,
        ...rows.slice(0, 200).map((row) => String(row[i] ?? '').length),
      );
      ws.getColumn(i + 1).width = Math.min(Math.max(longest + 2, 8), 60);
    });
  }

  get isEmpty(): boolean {
    return this.workbook.worksheets.length === 0;
  }

  async buffer(): Promise<Uint8Array> {
    return new Uint8Array(await this.workbook.xlsx.writeBuffer());
  }
}

interface Deps {
  prisma: PrismaClient;
  storage: FileStorage;
  bands: Map<ClassLevel, GradeBand[]>;
}

/** Each step writes one workbook; progress is reported per step. */
const STEPS = 7;

/**
 * Builds the zip and stores it under `fullExportKey(jobId)`. Data is read when the job runs,
 * so the export reflects the moment it was made.
 */
export async function buildFullExport(
  deps: Deps,
  jobId: string,
  schoolName: string,
  now: Date,
  onProgress: (progress: FullExportProgress) => Promise<void> | void,
): Promise<{ key: string; files: string[] }> {
  const { prisma } = deps;
  const files: Record<string, Uint8Array> = {};
  let done = 0;
  const step = async (): Promise<void> => {
    done += 1;
    await onProgress({ done, total: STEPS });
  };
  await onProgress({ done: 0, total: STEPS });

  const sessions = await prisma.academicSession.findMany({
    orderBy: { startDate: 'asc' },
    select: { id: true, name: true, status: true },
  });
  const sessionName = new Map(sessions.map((s) => [s.id, s.name]));
  const current = sessions.find((s) => s.status === 'CURRENT') ?? sessions.at(-1);

  // 1. Students, with their class in the current session.
  {
    const students = await prisma.student.findMany({
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      include: {
        user: { select: { loginId: true, status: true } },
        enrollments: {
          where: { sessionId: current?.id ?? '' },
          select: { schoolClass: { select: { name: true } } },
        },
      },
    });
    const book = new Book(schoolName);
    book.sheet(
      'Students',
      EXPORT_COLUMNS.students,
      students.map((s) => [
        s.studentNumber,
        s.admissionNumber,
        s.lastName,
        s.firstName,
        s.middleName,
        day(s.dateOfBirth),
        phone(s.parentPhone),
        s.homeAddress,
        s.stateOfOrigin,
        title(s.residency),
        title(s.status),
        s.enrollments[0]?.schoolClass.name ?? null,
        s.enrollments[0] ? (current?.name ?? null) : null,
        s.user.loginId,
        title(s.user.status),
        when(s.createdAt),
      ]),
    );
    files['students.xlsx'] = await book.buffer();
    await step();
  }

  // 2. Staff: teachers and the portal's Admins.
  {
    const [teachers, admins] = await Promise.all([
      prisma.teacher.findMany({
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        include: { user: { select: { loginId: true, status: true } } },
      }),
      prisma.user.findMany({
        where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] } },
        orderBy: [{ role: 'desc' }, { loginId: 'asc' }],
        select: { loginId: true, displayName: true, role: true, status: true, createdAt: true },
      }),
    ]);
    const book = new Book(schoolName);
    book.sheet(
      'Teachers',
      EXPORT_COLUMNS.teachers,
      teachers.map((t) => [
        t.user.loginId,
        t.lastName,
        t.firstName,
        phone(t.phone),
        title(t.status),
        title(t.user.status),
        when(t.createdAt),
      ]),
    );
    book.sheet(
      'Admins',
      EXPORT_COLUMNS.admins,
      admins.map((a) => [
        a.loginId,
        a.displayName,
        a.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin',
        title(a.status),
        when(a.createdAt),
      ]),
    );
    files['teachers.xlsx'] = await book.buffer();
    await step();
  }

  // 3. Academic structure: classes, subjects, departments, and per session what was taught by whom.
  {
    const [classes, subjects, departments, classSubjects, groups, teaching, classTeachers] =
      await Promise.all([
        prisma.schoolClass.findMany({ orderBy: { sortOrder: 'asc' } }),
        prisma.subject.findMany({ orderBy: { name: 'asc' } }),
        prisma.department.findMany({ orderBy: { name: 'asc' } }),
        prisma.classSubject.findMany({
          orderBy: [
            { sessionId: 'asc' },
            { schoolClass: { sortOrder: 'asc' } },
            { sortOrder: 'asc' },
          ],
          select: {
            sessionId: true,
            schoolClass: { select: { name: true } },
            subject: { select: { name: true } },
          },
        }),
        prisma.subjectGroup.findMany({
          orderBy: [{ sessionId: 'asc' }, { schoolClass: { sortOrder: 'asc' } }, { name: 'asc' }],
          select: {
            sessionId: true,
            name: true,
            schoolClass: { select: { name: true } },
            members: { select: { subject: { select: { name: true } } } },
          },
        }),
        prisma.teachingAssignment.findMany({
          orderBy: [
            { sessionId: 'asc' },
            { schoolClass: { sortOrder: 'asc' } },
            { startedAt: 'asc' },
          ],
          select: {
            sessionId: true,
            startedAt: true,
            endedAt: true,
            schoolClass: { select: { name: true } },
            subject: { select: { name: true } },
            teacher: {
              select: { firstName: true, lastName: true, user: { select: { loginId: true } } },
            },
          },
        }),
        prisma.classTeacherAssignment.findMany({
          orderBy: [
            { sessionId: 'asc' },
            { schoolClass: { sortOrder: 'asc' } },
            { startedAt: 'asc' },
          ],
          select: {
            sessionId: true,
            startedAt: true,
            endedAt: true,
            schoolClass: { select: { name: true } },
            teacher: {
              select: { firstName: true, lastName: true, user: { select: { loginId: true } } },
            },
          },
        }),
      ]);
    const book = new Book(schoolName);
    book.sheet(
      'Classes',
      EXPORT_COLUMNS.classes,
      classes.map((c) => [c.name, title(c.level), c.sortOrder, c.isActive ? 'Yes' : 'No']),
    );
    book.sheet(
      'Subjects',
      EXPORT_COLUMNS.subjects,
      subjects.map((s) => [s.name, s.code, s.isActive ? 'Yes' : 'No']),
    );
    book.sheet(
      'Departments',
      EXPORT_COLUMNS.departments,
      departments.map((d) => [d.name]),
    );
    book.sheet(
      'Class subjects',
      EXPORT_COLUMNS.classSubjects,
      classSubjects.map((cs) => [
        sessionName.get(cs.sessionId) ?? null,
        cs.schoolClass.name,
        cs.subject.name,
      ]),
    );
    book.sheet(
      'Subject groups',
      EXPORT_COLUMNS.subjectGroups,
      groups.map((g) => [
        sessionName.get(g.sessionId) ?? null,
        g.schoolClass.name,
        g.name,
        g.members.map((m) => m.subject.name).join(', '),
      ]),
    );
    book.sheet(
      'Subject teachers',
      EXPORT_COLUMNS.teachingAssignments,
      teaching.map((a) => [
        sessionName.get(a.sessionId) ?? null,
        a.schoolClass.name,
        a.subject.name,
        a.teacher.user.loginId,
        fullName(a.teacher),
        when(a.startedAt),
        when(a.endedAt),
      ]),
    );
    book.sheet(
      'Class teachers',
      EXPORT_COLUMNS.classTeachers,
      classTeachers.map((a) => [
        sessionName.get(a.sessionId) ?? null,
        a.schoolClass.name,
        a.teacher.user.loginId,
        fullName(a.teacher),
        when(a.startedAt),
        when(a.endedAt),
      ]),
    );
    files['classes-and-subjects.xlsx'] = await book.buffer();
    await step();
  }

  // 4. Enrollments, one sheet per session.
  {
    const book = new Book(schoolName);
    for (const session of sessions) {
      const enrollments = await prisma.enrollment.findMany({
        where: { sessionId: session.id },
        orderBy: [
          { schoolClass: { sortOrder: 'asc' } },
          { student: { lastName: 'asc' } },
          { student: { firstName: 'asc' } },
        ],
        select: {
          status: true,
          schoolClass: { select: { name: true } },
          department: { select: { name: true } },
          student: {
            select: {
              studentNumber: true,
              admissionNumber: true,
              firstName: true,
              middleName: true,
              lastName: true,
            },
          },
          subjects: { select: { subject: { select: { name: true } } } },
          promotion: { select: { outcome: true, nextClass: { select: { name: true } } } },
        },
      });
      book.sheet(
        session.name.replace('/', '-'),
        EXPORT_COLUMNS.enrollments,
        enrollments.map((e) => [
          e.student.admissionNumber,
          e.student.studentNumber,
          fullName(e.student),
          e.schoolClass.name,
          e.department?.name ?? null,
          title(e.status),
          e.subjects
            .map((s) => s.subject.name)
            .sort()
            .join(', ') || null,
          e.promotion ? title(e.promotion.outcome) : null,
          e.promotion?.nextClass?.name ?? null,
        ]),
      );
    }
    if (book.isEmpty) book.sheet('Enrollments', EXPORT_COLUMNS.enrollments, []);
    files['enrollments.xlsx'] = await book.buffer();
    await step();
  }

  // 5. Results: one workbook per term that has results, one sheet per class.
  const terms = await prisma.term.findMany({
    orderBy: [{ session: { startDate: 'asc' } }, { number: 'asc' }],
    select: { id: true, name: true, sessionId: true, daysOpened: true },
  });
  for (const term of terms) {
    const results = await prisma.result.findMany({
      where: { termId: term.id, deletedAt: null },
      orderBy: [
        { enrollment: { schoolClass: { sortOrder: 'asc' } } },
        { enrollment: { student: { lastName: 'asc' } } },
        { enrollment: { student: { firstName: 'asc' } } },
        { subject: { name: 'asc' } },
      ],
      select: {
        test1: true,
        test2: true,
        exam: true,
        test1Absent: true,
        test2Absent: true,
        examAbsent: true,
        subject: { select: { name: true } },
        enrollment: {
          select: {
            schoolClass: { select: { name: true, level: true } },
            student: {
              select: { admissionNumber: true, firstName: true, middleName: true, lastName: true },
            },
          },
        },
      },
    });
    if (results.length === 0) continue;
    const byClass = new Map<string, Cell[][]>();
    for (const r of results) {
      const row = toScoreRow(r);
      const complete = isComplete(row);
      const total = complete ? computeTotal(row) : null;
      const bands = deps.bands.get(r.enrollment.schoolClass.level) ?? [];
      const rows = byClass.get(r.enrollment.schoolClass.name) ?? [];
      rows.push([
        r.enrollment.student.admissionNumber,
        fullName(r.enrollment.student),
        r.subject.name,
        row.test1,
        row.test2,
        row.exam,
        total,
        total === null ? null : (gradeFor(total, bands)?.grade ?? null),
        complete ? 'Yes' : 'No',
      ]);
      byClass.set(r.enrollment.schoolClass.name, rows);
    }
    const book = new Book(schoolName);
    for (const [className, rows] of byClass) book.sheet(className, EXPORT_COLUMNS.results, rows);
    const session = sessionName.get(term.sessionId) ?? 'session';
    files[safeFileName(['results', session, term.name], 'xlsx')] = await book.buffer();
  }
  await step();

  // 6. Comments, attendance and affective domain, every term.
  {
    const comments = await prisma.termComment.findMany({
      orderBy: [
        { term: { session: { startDate: 'asc' } } },
        { term: { number: 'asc' } },
        { enrollment: { schoolClass: { sortOrder: 'asc' } } },
        { enrollment: { student: { lastName: 'asc' } } },
      ],
      select: {
        classTeacherComment: true,
        principalComment: true,
        daysPresent: true,
        punctuality: true,
        neatness: true,
        honesty: true,
        cooperation: true,
        attentiveness: true,
        leadership: true,
        term: { select: { name: true, sessionId: true, daysOpened: true } },
        enrollment: {
          select: {
            schoolClass: { select: { name: true } },
            student: {
              select: { admissionNumber: true, firstName: true, middleName: true, lastName: true },
            },
          },
        },
      },
    });
    const book = new Book(schoolName);
    book.sheet(
      'Comments',
      EXPORT_COLUMNS.comments,
      comments.map((c) => [
        sessionName.get(c.term.sessionId) ?? null,
        c.term.name,
        c.enrollment.schoolClass.name,
        c.enrollment.student.admissionNumber,
        fullName(c.enrollment.student),
        c.classTeacherComment,
        c.principalComment,
        c.term.daysOpened,
        c.daysPresent,
        c.term.daysOpened !== null && c.daysPresent !== null
          ? c.term.daysOpened - c.daysPresent
          : null,
        c.punctuality,
        c.neatness,
        c.honesty,
        c.cooperation,
        c.attentiveness,
        c.leadership,
      ]),
    );
    files['comments.xlsx'] = await book.buffer();
    await step();
  }

  // 7. Publication history.
  {
    const publications = await prisma.resultPublication.findMany({
      orderBy: [
        { term: { session: { startDate: 'asc' } } },
        { term: { number: 'asc' } },
        { schoolClass: { sortOrder: 'asc' } },
      ],
      select: {
        status: true,
        version: true,
        publishedAt: true,
        unpublishedAt: true,
        unpublishReason: true,
        forced: true,
        forceReason: true,
        term: { select: { name: true, sessionId: true } },
        schoolClass: { select: { name: true } },
        publishedBy: { select: { displayName: true, loginId: true } },
        unpublishedBy: { select: { displayName: true, loginId: true } },
      },
    });
    const book = new Book(schoolName);
    book.sheet(
      'Publications',
      EXPORT_COLUMNS.publications,
      publications.map((p) => [
        sessionName.get(p.term.sessionId) ?? null,
        p.term.name,
        p.schoolClass.name,
        title(p.status),
        p.version,
        when(p.publishedAt),
        userName(p.publishedBy),
        p.forced ? 'Yes' : 'No',
        p.forceReason,
        when(p.unpublishedAt),
        userName(p.unpublishedBy),
        p.unpublishReason,
      ]),
    );
    files['publication-history.xlsx'] = await book.buffer();
    await step();
  }

  const names = Object.keys(files);
  files['README.txt'] = new TextEncoder().encode(readme(schoolName, now, names));
  const zip = Buffer.from(zipSync(files, { level: 6 }));
  const key = fullExportKey(jobId);
  await deps.storage.put(key, zip);
  return { key, files: Object.keys(files) };
}

function readme(schoolName: string, now: Date, names: readonly string[]): string {
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(now);
  return [
    `${schoolName}: full data export`,
    `Made on ${time} (Lagos time).`,
    '',
    'Files:',
    '  students.xlsx              every student, with their class in the current session',
    '  teachers.xlsx              teachers and the portal Admins',
    '  classes-and-subjects.xlsx  classes, subjects, departments, class subjects, SS subject',
    '                             groups, subject teachers and class teachers per session',
    '  enrollments.xlsx           one sheet per session: class, department, subjects taken,',
    '                             end-of-session outcome',
    '  results_<session>_<term>.xlsx  one sheet per class: Test 1, Test 2, Exam, total, grade',
    '                             (ABS = absent, counted as 0; empty = not entered)',
    '  comments.xlsx              class teacher comments, head remarks, attendance, affective domain',
    '  publication-history.xlsx   when each class was published or unpublished, and by whom',
    '',
    'Not included: passwords, login sessions, parent link codes, SMS message texts, photos and',
    'signatures. Grades use the grading scale in Settings at the time of this export.',
    '',
    `This export holds students' personal data. Keep it safe and delete copies you no longer need.`,
    '',
    `In this zip: ${names.join(', ')}`,
    '',
  ].join('\n');
}
