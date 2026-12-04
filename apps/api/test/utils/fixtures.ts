import { normaliseLoginId, type Role } from '@asafa/shared';
import { type PrismaService } from '../../src/infra/prisma/prisma.service';
import { hashPassword } from '../../src/modules/auth/password-hashing';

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
  overrides: { admissionNumber?: string; firstName?: string; lastName?: string } = {},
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
      parentPhone: '+2348031234567',
      homeAddress: '12 Lagos-Badagry Expressway, Agbara',
      stateOfOrigin: 'Ogun',
    },
  });
  return { ...user, studentId: student.id };
}

/** A teacher user with its profile (BE-1.5 fields). */
export async function createTeacherUser(
  prisma: PrismaService,
  overrides: { teacherNumber?: string; phone?: string } = {},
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
    },
  });
  return { ...user, teacherId: teacher.id };
}
