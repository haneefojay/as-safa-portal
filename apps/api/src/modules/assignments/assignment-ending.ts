import { AuditAction, AuditEntity } from '@asafa/shared';
import { type Prisma } from '../../generated/prisma/client';
import { type Tx } from '../../infra/prisma/prisma.service';
import { type AuditActor, type AuditService } from '../audit/audit.service';

/**
 * Ends active teaching assignments and class-teacher roles matching `where`, with one audit
 * row each, inside the caller's transaction. Used by end, replace, handover, teacher revoke
 * and removing a subject from a class.
 */
export async function endTeachingAssignments(
  tx: Tx,
  audit: AuditService,
  actor: AuditActor,
  where: Prisma.TeachingAssignmentWhereInput,
  meta: Prisma.InputJsonValue,
  now: Date = new Date(),
): Promise<{ id: string; classId: string; subjectId: string; sessionId: string }[]> {
  const rows = await tx.teachingAssignment.findMany({ where: { ...where, endedAt: null } });
  if (rows.length === 0) return [];
  await tx.teachingAssignment.updateMany({
    where: { id: { in: rows.map((r) => r.id) } },
    data: { endedAt: now },
  });
  for (const row of rows) {
    await audit.record(tx, {
      actor,
      action: AuditAction.ASSIGNMENT_ENDED,
      entityType: AuditEntity.TEACHING_ASSIGNMENT,
      entityId: row.id,
      before: {
        teacherId: row.teacherId,
        classId: row.classId,
        subjectId: row.subjectId,
        endedAt: null,
      },
      after: { endedAt: now.toISOString() },
      meta,
    });
  }
  return rows;
}

export async function endClassTeacherRoles(
  tx: Tx,
  audit: AuditService,
  actor: AuditActor,
  where: Prisma.ClassTeacherAssignmentWhereInput,
  meta: Prisma.InputJsonValue,
  now: Date = new Date(),
): Promise<{ id: string; classId: string; sessionId: string; teacherId: string }[]> {
  const rows = await tx.classTeacherAssignment.findMany({ where: { ...where, endedAt: null } });
  if (rows.length === 0) return [];
  await tx.classTeacherAssignment.updateMany({
    where: { id: { in: rows.map((r) => r.id) } },
    data: { endedAt: now },
  });
  for (const row of rows) {
    await audit.record(tx, {
      actor,
      action: AuditAction.CLASS_TEACHER_CHANGED,
      entityType: AuditEntity.SCHOOL_CLASS,
      entityId: row.classId,
      before: { teacherId: row.teacherId, sessionId: row.sessionId },
      after: { teacherId: null, sessionId: row.sessionId },
      meta,
    });
  }
  return rows;
}
