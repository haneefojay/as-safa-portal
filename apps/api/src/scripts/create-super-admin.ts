import { PrismaPg } from '@prisma/adapter-pg';
import { AuditAction, AuditEntity, createAdminRequestSchema, Role } from '@asafa/shared';
import { PrismaClient } from '../generated/prisma/client';
import { generatePassword, hashPassword } from '../modules/auth/password-hashing';

/**
 * `create-super-admin` (BE-9.5 go-live, docs/ops/deployment.md). Creates the school's real Super
 * Admin on a fresh production database, where no seed runs:
 *
 *   docker compose ... run --rm api node dist/scripts/create-super-admin.js <username> "<Full name>"
 *
 * Prints a generated 6-character password once (it must be changed at first login, like every
 * account). Refuses when an active Super Admin already exists, unless `--additional` is passed.
 * Audited as `admin.created` with no actor (a system action).
 */
export interface CreateSuperAdminInput {
  username: string;
  displayName: string;
  additional?: boolean;
}

export interface CreatedSuperAdmin {
  userId: string;
  username: string;
  temporaryPassword: string;
}

export class CreateSuperAdminError extends Error {}

export async function createSuperAdmin(
  prisma: PrismaClient,
  input: CreateSuperAdminInput,
): Promise<CreatedSuperAdmin> {
  const parsed = createAdminRequestSchema.safeParse({
    username: input.username,
    displayName: input.displayName,
  });
  if (!parsed.success) {
    throw new CreateSuperAdminError(parsed.error.issues.map((issue) => issue.message).join(' '));
  }
  const { username, displayName } = parsed.data;
  const temporaryPassword = generatePassword();
  const passwordHash = await hashPassword(temporaryPassword);

  const user = await prisma.$transaction(async (tx) => {
    const existing = await tx.user.count({
      where: { role: Role.SUPER_ADMIN, status: 'ACTIVE' },
    });
    if (existing > 0 && !input.additional) {
      throw new CreateSuperAdminError(
        'An active Super Admin already exists. Pass --additional to create another one.',
      );
    }
    if (await tx.user.findUnique({ where: { loginId: username }, select: { id: true } })) {
      throw new CreateSuperAdminError(`The username ${username} is already taken.`);
    }
    const created = await tx.user.create({
      data: {
        role: Role.SUPER_ADMIN,
        loginId: username,
        displayName,
        passwordHash,
        mustChangePassword: true,
      },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: null,
        actorRole: null,
        action: AuditAction.ADMIN_CREATED,
        entityType: AuditEntity.USER,
        entityId: created.id,
        after: { username: created.loginId, displayName, role: Role.SUPER_ADMIN },
        meta: { via: 'cli:create-super-admin' },
      },
    });
    return created;
  });
  return { userId: user.id, username: user.loginId, temporaryPassword };
}

async function main(argv: readonly string[]): Promise<void> {
  const additional = argv.includes('--additional');
  const [username, displayName] = argv.filter((arg) => !arg.startsWith('--'));
  if (!username || !displayName) {
    process.stderr.write(
      'Usage: create-super-admin <username> "<Full name>" [--additional]\n' +
        'Example: create-super-admin umar.azeez "Umar Abdul Azeez"\n',
    );
    process.exit(2);
  }
  try {
    process.loadEnvFile('../../.env');
  } catch {
    // No .env (production): rely on the environment.
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const created = await createSuperAdmin(prisma, { username, displayName, additional });
    // The one place this password is ever shown (AGENTS.md: shown once, never logged).
    process.stdout.write(
      `Created Super Admin.\n  Username: ${created.username}\n  Temporary password: ${created.temporaryPassword}\n` +
        'Give it to the person privately. They must change it at first login.\n',
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(
      `create-super-admin failed: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exit(1);
  });
}
