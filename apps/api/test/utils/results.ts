import { type PrismaService } from '../../src/infra/prisma/prisma.service';
import {
  addClassSubjects,
  createClass,
  createClassTeacher,
  createStudentUser,
  createSubject,
  createTeacherUser,
  enroll,
  FULL_CONDUCT,
  type TestUser,
} from './fixtures';

let families = 0;

export interface ClassStudent {
  enrollmentId: string;
  studentId: string;
  firstName: string;
  lastName: string;
  admissionNumber: string;
  parentPhone: string;
}

export interface CompleteClass {
  classId: string;
  className: string;
  subjectIds: string[];
  students: ClassStudent[];
}

/**
 * A class with every student's scores, class teacher comment, attendance and affective domain
 * entered, and a signed class teacher, ready to publish.
 * Surnames are unique across calls (`Family001`, …), in roster order within a class.
 * Student i scores exam `40 + i` in every subject (so positions are 1..n with the last student
 * first), unless `exams` gives the exam per student.
 */
export async function createCompleteClass(
  prisma: PrismaService,
  options: {
    sessionId: string;
    termId: string;
    enteredBy: TestUser;
    size: number;
    name?: string;
    subjects?: number;
    firstNames?: string[];
    phones?: string[];
    exams?: number[];
  },
): Promise<CompleteClass> {
  const schoolClass = await createClass(prisma, { name: options.name, level: 'JSS' });
  const subjects = [];
  for (let s = 0; s < (options.subjects ?? 2); s += 1) {
    subjects.push(await createSubject(prisma));
  }
  const subjectIds = subjects.map((s) => s.id);
  await addClassSubjects(prisma, schoolClass.id, options.sessionId, subjectIds);
  const classTeacher = await createTeacherUser(prisma);
  await createClassTeacher(prisma, {
    teacherId: classTeacher.teacherId,
    classId: schoolClass.id,
    sessionId: options.sessionId,
  });
  const students: ClassStudent[] = [];
  for (let i = 0; i < options.size; i += 1) {
    const firstName = options.firstNames?.[i] ?? `Kid${i}`;
    families += 1;
    const lastName = `Family${String(families).padStart(3, '0')}`;
    const parentPhone = options.phones?.[i] ?? `+23480${String(30000000 + i).padStart(8, '0')}`;
    const user = await createStudentUser(prisma, { firstName, lastName, parentPhone });
    const enrollmentId = await enroll(prisma, {
      studentId: user.studentId,
      sessionId: options.sessionId,
      classId: schoolClass.id,
    });
    const student = await prisma.student.findUniqueOrThrow({ where: { id: user.studentId } });
    students.push({
      enrollmentId,
      studentId: user.studentId,
      firstName,
      lastName,
      admissionNumber: student.admissionNumber,
      parentPhone,
    });
    await prisma.result.createMany({
      data: subjectIds.map((subjectId) => ({
        enrollmentId,
        subjectId,
        termId: options.termId,
        test1: 15,
        test2: 15,
        exam: options.exams?.[i] ?? 40 + (i % 20),
        enteredById: options.enteredBy.id,
        updatedById: options.enteredBy.id,
      })),
    });
    await prisma.termComment.create({
      data: {
        enrollmentId,
        termId: options.termId,
        classTeacherComment: 'A good term.',
        classTeacherCommentAt: new Date(),
        ...FULL_CONDUCT,
      },
    });
  }
  return { classId: schoolClass.id, className: schoolClass.name, subjectIds, students };
}
