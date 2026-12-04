import { TERM_NAMES, TERM_NUMBERS } from '@asafa/shared';
import { type PrismaClient } from '../generated/prisma/client';

/**
 * BE-2.5 development data (docs/testing/testing-strategy.md): 2026/2027 with First Term
 * active, Nursery 1 to SS3, ~30 subjects, three departments, SS choose-one groups, 12 teachers
 * with assignments (including a Chemistry teacher across SS1 to SS3) and ~120 students with
 * enrollments and SS subject lists. Every person here is made up. Term dates are placeholders
 * (Q15). Scores for two classes arrive with BE-4.
 */

const day = (value: string) => new Date(`${value}T00:00:00Z`);

type Level = 'EARLY_YEARS' | 'PRIMARY' | 'JSS' | 'SSS';

const CLASSES: [string, Level][] = [
  ['Nursery 1', 'EARLY_YEARS'],
  ['Nursery 2', 'EARLY_YEARS'],
  ['Primary 1', 'PRIMARY'],
  ['Primary 2', 'PRIMARY'],
  ['Primary 3', 'PRIMARY'],
  ['Primary 4', 'PRIMARY'],
  ['Primary 5', 'PRIMARY'],
  ['Primary 6', 'PRIMARY'],
  ['JSS1', 'JSS'],
  ['JSS2', 'JSS'],
  ['JSS3', 'JSS'],
  ['SS1', 'SSS'],
  ['SS2', 'SSS'],
  ['SS3', 'SSS'],
];

const SUBJECTS: [string, string][] = [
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
  ['Christian Religious Studies', 'CRS'],
  ['Islamic Religious Studies', 'IRS'],
  ['Data Processing', 'DPR'],
  ['Technical Drawing', 'TDR'],
];

/** Non-SS classes: every student offers all of these (ADR-0008). SSS: what is available. */
const CLASS_SUBJECTS: Record<Level, string[]> = {
  EARLY_YEARS: ['ENG', 'MTH', 'PHN', 'HWR', 'CRA', 'BSC'],
  PRIMARY: ['ENG', 'MTH', 'BSC', 'SOS', 'CIV', 'VRB', 'QTR', 'CMP', 'PHE', 'AGR', 'YOR', 'CRA'],
  JSS: [
    'ENG',
    'MTH',
    'BSC',
    'BTE',
    'SOS',
    'CIV',
    'BUS',
    'CCA',
    'CMP',
    'PHE',
    'AGR',
    'HEC',
    'YOR',
    'FRE',
    'HIS',
  ],
  SSS: [
    'ENG',
    'MTH',
    'CIV',
    'PHY',
    'CHM',
    'BIO',
    'FMT',
    'AGR',
    'FSH',
    'ECO',
    'GOV',
    'LIT',
    'GEO',
    'COM',
    'ACC',
    'CRS',
    'IRS',
    'DPR',
    'TDR',
  ],
};

/** SS choose-one groups: a student takes at most one of each (Q3). */
const SS_GROUPS: [string, string[]][] = [
  ['Agric/Fishery', ['AGR', 'FSH']],
  ['Religious Studies', ['CRS', 'IRS']],
];

const DEPARTMENTS = ['Science', 'Arts', 'Commercial'] as const;

/** SS subjects by department, on top of English, Mathematics and Civic Education. */
const DEPARTMENT_SUBJECTS: Record<(typeof DEPARTMENTS)[number], string[]> = {
  Science: ['PHY', 'CHM', 'BIO', 'FMT'],
  Arts: ['LIT', 'GOV', 'GEO', 'ECO'],
  Commercial: ['ECO', 'COM', 'ACC', 'GOV'],
};

interface SeedTeacher {
  number: string;
  firstName: string;
  lastName: string;
  classTeacherOf: string[];
  /** [subject code, class names] */
  teaches: [string, string[]][];
}

const SS = ['SS1', 'SS2', 'SS3'];
const JSS = ['JSS1', 'JSS2', 'JSS3'];
const allOf = (level: Level, classes: string[]): [string, string[]][] =>
  CLASS_SUBJECTS[level].map((code) => [code, classes]);

/**
 * Gaps are deliberate (French, Yoruba in JSS, Data Processing, Technical Drawing, Geography):
 * the assignment overview should show "No teacher" somewhere.
 */
const TEACHERS: SeedTeacher[] = [
  {
    number: 'ASA-T001',
    firstName: 'Chinedu',
    lastName: 'Okafor',
    classTeacherOf: ['SS1'],
    teaches: [['CHM', SS]],
  },
  {
    number: 'ASA-T002',
    firstName: 'Funmilayo',
    lastName: 'Adeyemi',
    classTeacherOf: ['SS2'],
    teaches: [
      ['PHY', SS],
      ['FMT', SS],
    ],
  },
  {
    number: 'ASA-T003',
    firstName: 'Ibrahim',
    lastName: 'Musa',
    classTeacherOf: ['SS3'],
    teaches: [
      ['BIO', SS],
      ['AGR', SS],
      ['FSH', SS],
    ],
  },
  {
    number: 'ASA-T004',
    firstName: 'Ngozi',
    lastName: 'Eze',
    classTeacherOf: ['JSS1'],
    teaches: [
      ['ENG', [...SS, ...JSS]],
      ['LIT', SS],
    ],
  },
  {
    number: 'ASA-T005',
    firstName: 'Olumide',
    lastName: 'Bakare',
    classTeacherOf: [],
    teaches: [['MTH', [...SS, ...JSS]]],
  },
  {
    number: 'ASA-T006',
    firstName: 'Halima',
    lastName: 'Abubakar',
    classTeacherOf: [],
    teaches: [
      ['ECO', SS],
      ['COM', SS],
      ['ACC', SS],
      ['GOV', SS],
      ['BUS', JSS],
    ],
  },
  {
    number: 'ASA-T007',
    firstName: 'Tunde',
    lastName: 'Ogunleye',
    classTeacherOf: ['JSS2'],
    teaches: [
      ['SOS', JSS],
      ['CIV', [...SS, ...JSS]],
      ['HIS', JSS],
      ['CRS', SS],
      ['IRS', SS],
    ],
  },
  {
    number: 'ASA-T008',
    firstName: 'Blessing',
    lastName: 'Okon',
    classTeacherOf: ['JSS3'],
    teaches: [
      ['BSC', JSS],
      ['BTE', JSS],
      ['CMP', JSS],
      ['AGR', JSS],
      ['HEC', JSS],
      ['CCA', JSS],
      ['PHE', JSS],
    ],
  },
  {
    number: 'ASA-T009',
    firstName: 'Aminat',
    lastName: 'Lawal',
    classTeacherOf: ['Nursery 1', 'Nursery 2'],
    teaches: allOf('EARLY_YEARS', ['Nursery 1', 'Nursery 2']),
  },
  {
    number: 'ASA-T010',
    firstName: 'Grace',
    lastName: 'Adebayo',
    classTeacherOf: ['Primary 1', 'Primary 2'],
    teaches: allOf('PRIMARY', ['Primary 1', 'Primary 2']),
  },
  {
    number: 'ASA-T011',
    firstName: 'Emmanuel',
    lastName: 'Nwosu',
    classTeacherOf: ['Primary 3', 'Primary 4'],
    teaches: allOf('PRIMARY', ['Primary 3', 'Primary 4']),
  },
  {
    number: 'ASA-T012',
    firstName: 'Kehinde',
    lastName: 'Afolabi',
    classTeacherOf: ['Primary 5', 'Primary 6'],
    teaches: allOf('PRIMARY', ['Primary 5', 'Primary 6']),
  },
];

const FIRST_NAMES = [
  'Aisha',
  'Tobi',
  'Chiamaka',
  'Emeka',
  'Zainab',
  'Femi',
  'Adaeze',
  'Yusuf',
  'Temitope',
  'Obinna',
  'Fatima',
  'Seun',
  'Ifeoma',
  'Musa',
  'Bisola',
  'Uche',
  'Hauwa',
  'Kunle',
  'Nkechi',
  'Sadiq',
  'Damilola',
  'Chidi',
  'Maryam',
  'Tolani',
  'Ebuka',
  'Rukayat',
  'Ayomide',
  'Kelechi',
  'Halimat',
  'Dayo',
];
const LAST_NAMES = [
  'Adewale',
  'Okonkwo',
  'Bello',
  'Ogunbiyi',
  'Nwachukwu',
  'Sanni',
  'Olawale',
  'Ibekwe',
  'Danjuma',
  'Akinola',
  'Eze',
  'Balogun',
  'Obi',
  'Yakubu',
  'Oyelaran',
  'Chukwu',
  'Aliyu',
  'Fashola',
  'Onyema',
  'Salami',
];
const STATES = [
  'Ogun',
  'Lagos',
  'Oyo',
  'Osun',
  'Anambra',
  'Enugu',
  'Kwara',
  'Kano',
  'Edo',
  'Delta',
];
const STREETS = [
  'Lagos-Badagry Expressway',
  'Igbesa Road',
  'Agbara Estate Road',
  'Ilogbo Road',
  'Atan Road',
];

/** Students per class (~120 in all); SS classes are larger so the subject matrix has rows. */
const STUDENTS_PER_CLASS: Record<Level, number> = { EARLY_YEARS: 6, PRIMARY: 8, JSS: 9, SSS: 11 };

/** Rough age at the start of the session, for believable dates of birth. */
const AGE_BY_CLASS: Record<string, number> = Object.fromEntries(
  CLASSES.map(([name], i) => [name, 3 + i]),
);

export async function seedSchool(prisma: PrismaClient, passwordHash: string): Promise<string> {
  if ((await prisma.academicSession.count()) > 0) {
    return 'School data already exists; skipped.';
  }

  return prisma.$transaction(
    async (tx) => {
      const session = await tx.academicSession.create({
        data: {
          name: '2026/2027',
          startDate: day('2026-09-01'),
          endDate: day('2027-07-31'),
          status: 'CURRENT',
          terms: {
            create: TERM_NUMBERS.map((number) => ({
              number,
              name: TERM_NAMES[number],
              // Placeholder dates (Q15); the Admin enters the real ones.
              ...(number === 1
                ? {
                    startDate: day('2026-09-07'),
                    endDate: day('2026-12-11'),
                    nextTermBegins: day('2027-01-04'),
                    isActive: true,
                  }
                : number === 2
                  ? {
                      startDate: day('2027-01-04'),
                      endDate: day('2027-04-01'),
                      nextTermBegins: day('2027-04-26'),
                    }
                  : { startDate: day('2027-04-26'), endDate: day('2027-07-23') }),
            })),
          },
        },
      });

      const classes = new Map<string, { id: string; level: Level }>();
      for (const [index, [name, level]] of CLASSES.entries()) {
        const row = await tx.schoolClass.create({
          data: { name, level, sortOrder: (index + 1) * 10 },
        });
        classes.set(name, { id: row.id, level });
      }

      const subjects = new Map<string, string>();
      for (const [name, code] of SUBJECTS) {
        subjects.set(code, (await tx.subject.create({ data: { name, code } })).id);
      }
      const subjectId = (code: string) => {
        const id = subjects.get(code);
        if (!id) throw new Error(`Unknown subject code ${code}`);
        return id;
      };

      const departments = new Map<string, string>();
      for (const name of DEPARTMENTS) {
        departments.set(name, (await tx.department.create({ data: { name } })).id);
      }

      for (const [, schoolClass] of classes) {
        await tx.classSubject.createMany({
          data: CLASS_SUBJECTS[schoolClass.level].map((code, index) => ({
            classId: schoolClass.id,
            sessionId: session.id,
            subjectId: subjectId(code),
            sortOrder: index + 1,
          })),
        });
        if (schoolClass.level === 'SSS') {
          for (const [name, codes] of SS_GROUPS) {
            await tx.subjectGroup.create({
              data: {
                classId: schoolClass.id,
                sessionId: session.id,
                name,
                members: { create: codes.map((code) => ({ subjectId: subjectId(code) })) },
              },
            });
          }
        }
      }

      const classId = (name: string) => {
        const row = classes.get(name);
        if (!row) throw new Error(`Unknown class ${name}`);
        return row.id;
      };

      for (const [index, t] of TEACHERS.entries()) {
        const user = await tx.user.create({
          data: {
            role: 'TEACHER',
            loginId: t.number,
            passwordHash,
            mustChangePassword: false,
            displayName: `${t.firstName} ${t.lastName}`,
          },
        });
        const teacher = await tx.teacher.create({
          data: {
            userId: user.id,
            firstName: t.firstName,
            lastName: t.lastName,
            phone: `+23480300010${String(index + 1).padStart(2, '0')}`,
          },
        });
        for (const name of t.classTeacherOf) {
          await tx.classTeacherAssignment.create({
            data: { teacherId: teacher.id, classId: classId(name), sessionId: session.id },
          });
        }
        await tx.teachingAssignment.createMany({
          data: t.teaches.flatMap(([code, classNames]) =>
            classNames.map((name) => ({
              teacherId: teacher.id,
              classId: classId(name),
              subjectId: subjectId(code),
              sessionId: session.id,
            })),
          ),
        });
      }

      let n = 0;
      for (const [className, schoolClass] of classes) {
        for (let i = 0; i < STUDENTS_PER_CLASS[schoolClass.level]; i += 1) {
          n += 1;
          const firstName = FIRST_NAMES[(n * 7) % FIRST_NAMES.length]!;
          const lastName = LAST_NAMES[(n * 3) % LAST_NAMES.length]!;
          const number = String(n).padStart(3, '0');
          const admissionNumber = `ASA/2026/${number}`;
          const user = await tx.user.create({
            data: {
              role: 'STUDENT',
              loginId: admissionNumber,
              passwordHash,
              mustChangePassword: false,
              displayName: `${firstName} ${lastName}`,
            },
          });
          const birthYear = 2026 - (AGE_BY_CLASS[className] ?? 10);
          const student = await tx.student.create({
            data: {
              userId: user.id,
              studentNumber: `STU-${number}`,
              admissionNumber,
              firstName,
              middleName: n % 4 === 0 ? FIRST_NAMES[(n * 11) % FIRST_NAMES.length]! : null,
              lastName,
              dateOfBirth: day(
                `${birthYear}-${String((n % 12) + 1).padStart(2, '0')}-${String((n % 27) + 1).padStart(2, '0')}`,
              ),
              parentPhone: `+2348031${String(100000 + n).slice(-6)}`,
              homeAddress: `${(n % 40) + 1} ${STREETS[n % STREETS.length]}, Agbara`,
              stateOfOrigin: STATES[n % STATES.length]!,
              residency: n % 5 === 0 ? 'BOARDING' : 'DAY',
            },
          });

          const department =
            schoolClass.level === 'SSS' ? DEPARTMENTS[i % DEPARTMENTS.length]! : null;
          const enrollment = await tx.enrollment.create({
            data: {
              studentId: student.id,
              sessionId: session.id,
              classId: schoolClass.id,
              departmentId: department ? departments.get(department)! : null,
            },
          });
          if (department) {
            // Core + department subjects + one from each group. The last student in each SS
            // class has no religious subject, so the "none chosen" warning has an example.
            const codes = [
              'ENG',
              'MTH',
              'CIV',
              ...DEPARTMENT_SUBJECTS[department],
              i % 2 === 0 ? 'AGR' : 'FSH',
            ];
            if (i < STUDENTS_PER_CLASS.SSS - 1) codes.push(i % 3 === 0 ? 'IRS' : 'CRS');
            await tx.studentSubject.createMany({
              data: [...new Set(codes)].map((code) => ({
                enrollmentId: enrollment.id,
                subjectId: subjectId(code),
              })),
            });
          }
        }
      }

      return `Created 2026/2027 (First Term active), ${classes.size} classes, ${subjects.size} subjects, ${TEACHERS.length} teachers (ASA-T001 to ASA-T${String(TEACHERS.length).padStart(3, '0')}), ${n} students (ASA/2026/001 to ASA/2026/${String(n).padStart(3, '0')}).`;
    },
    { timeout: 120_000 },
  );
}
