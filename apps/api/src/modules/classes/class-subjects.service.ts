import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  type ClassSubject,
  type ClassSubjectList,
  type CopyClassSubjectsRequest,
  type CreateSubjectGroupRequest,
  ErrorCode,
  type ReplaceClassSubjectsRequest,
  type SubjectGroup,
  type UpdateSubjectGroupRequest,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { type SchoolClass as ClassRow } from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { actorOf } from '../academic/academic.util';
import { AcademicService } from '../academic/academic.service';
import { endTeachingAssignments } from '../assignments/assignment-ending';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import { ResultsLookup } from '../results/results-lookup';
import { duplicateField } from '../users/user-accounts.service';

type Db = Tx | PrismaService;

const groupInclude = {
  members: { include: { subject: true }, orderBy: { subject: { name: 'asc' } } },
} as const;

/** The subjects of a class in a session, in report card order, with their group (SS). */
export async function loadClassSubjects(
  db: Db,
  classId: string,
  sessionId: string,
): Promise<ClassSubject[]> {
  const [rows, members] = await Promise.all([
    db.classSubject.findMany({
      where: { classId, sessionId },
      include: { subject: true },
      orderBy: [{ sortOrder: 'asc' }, { subject: { name: 'asc' } }],
    }),
    db.subjectGroupMember.findMany({ where: { group: { classId, sessionId } } }),
  ]);
  const groupOf = new Map(members.map((m) => [m.subjectId, m.groupId]));
  return rows.map((row) => ({
    subjectId: row.subjectId,
    name: row.subject.name,
    code: row.subject.code,
    sortOrder: row.sortOrder,
    isActive: row.subject.isActive,
    groupId: groupOf.get(row.subjectId) ?? null,
  }));
}

function invalid(message: string, path: (string | number)[]): AppException {
  return new AppException(400, ErrorCode.VALIDATION_FAILED, message, [{ path, message }]);
}

/**
 * Class subject lists per session and SS choose-one groups (BE-2.2). Removing a subject also
 * removes it from groups and from SS students' choices and ends its teaching assignment, all
 * in one transaction.
 */
@Injectable()
export class ClassSubjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly academic: AcademicService,
    private readonly audit: AuditService,
    private readonly results: ResultsLookup,
  ) {}

  async list(classId: string, sessionId: string | undefined): Promise<ClassSubjectList> {
    await this.findClass(this.prisma, classId);
    const session = await this.academic.resolveSession(this.prisma, sessionId);
    return {
      classId,
      sessionId: session.id,
      subjects: await loadClassSubjects(this.prisma, classId, session.id),
    };
  }

  async replace(
    auth: AuthContext,
    classId: string,
    input: ReplaceClassSubjectsRequest,
  ): Promise<ClassSubjectList> {
    await this.prisma.$transaction(async (tx) => {
      await this.findClass(tx, classId);
      await this.academic.requireSession(tx, input.sessionId);
      const sessionId = input.sessionId;
      const existing = await tx.classSubject.findMany({ where: { classId, sessionId } });
      const existingIds = new Set(existing.map((row) => row.subjectId));
      const wanted = new Map(input.subjects.map((s) => [s.subjectId, s.sortOrder]));

      const added = input.subjects.filter((s) => !existingIds.has(s.subjectId));
      if (added.length > 0) {
        const subjects = await tx.subject.findMany({
          where: { id: { in: added.map((s) => s.subjectId) } },
        });
        const byId = new Map(subjects.map((s) => [s.id, s]));
        for (const [index, item] of input.subjects.entries()) {
          if (existingIds.has(item.subjectId)) continue;
          const subject = byId.get(item.subjectId);
          if (!subject) throw invalid('Unknown subject.', ['subjects', index, 'subjectId']);
          if (!subject.isActive) {
            throw invalid(`${subject.name} is deactivated.`, ['subjects', index, 'subjectId']);
          }
        }
      }

      const removed = existing.filter((row) => !wanted.has(row.subjectId)).map((r) => r.subjectId);
      if (removed.length > 0)
        await this.removeSubjects(tx, auth, classId, sessionId, removed, input.force);

      for (const row of existing) {
        const sortOrder = wanted.get(row.subjectId);
        if (sortOrder !== undefined && sortOrder !== row.sortOrder) {
          await tx.classSubject.update({ where: { id: row.id }, data: { sortOrder } });
        }
      }
      if (added.length > 0) {
        await tx.classSubject.createMany({
          data: added.map((s) => ({
            classId,
            sessionId,
            subjectId: s.subjectId,
            sortOrder: s.sortOrder,
          })),
        });
      }

      const orderChanged = existing.some((row) => {
        const sortOrder = wanted.get(row.subjectId);
        return sortOrder !== undefined && sortOrder !== row.sortOrder;
      });
      if (added.length > 0 || removed.length > 0 || orderChanged) {
        await this.audit.record(tx, {
          actor: actorOf(auth),
          action: AuditAction.CLASS_SUBJECTS_CHANGED,
          entityType: AuditEntity.SCHOOL_CLASS,
          entityId: classId,
          before: {
            subjects: existing.map((r) => ({ subjectId: r.subjectId, sortOrder: r.sortOrder })),
          },
          after: { subjects: input.subjects },
          meta: { sessionId, added: added.map((s) => s.subjectId), removed, forced: input.force },
        });
      }
    });
    return this.list(classId, input.sessionId);
  }

  /** Adds the source session's (active) subjects that the target session does not have yet. */
  async copyFrom(
    auth: AuthContext,
    classId: string,
    input: CopyClassSubjectsRequest,
  ): Promise<ClassSubjectList> {
    await this.prisma.$transaction(async (tx) => {
      await this.findClass(tx, classId);
      await this.academic.requireSession(tx, input.fromSessionId, 'fromSessionId');
      await this.academic.requireSession(tx, input.toSessionId, 'toSessionId');
      const [source, target] = await Promise.all([
        tx.classSubject.findMany({
          where: { classId, sessionId: input.fromSessionId, subject: { isActive: true } },
        }),
        tx.classSubject.findMany({ where: { classId, sessionId: input.toSessionId } }),
      ]);
      const have = new Set(target.map((r) => r.subjectId));
      const toAdd = source.filter((r) => !have.has(r.subjectId));
      if (toAdd.length === 0) return;
      await tx.classSubject.createMany({
        data: toAdd.map((r) => ({
          classId,
          sessionId: input.toSessionId,
          subjectId: r.subjectId,
          sortOrder: r.sortOrder,
        })),
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.CLASS_SUBJECTS_CHANGED,
        entityType: AuditEntity.SCHOOL_CLASS,
        entityId: classId,
        before: { subjectIds: target.map((r) => r.subjectId) },
        after: { subjectIds: [...target, ...toAdd].map((r) => r.subjectId) },
        meta: { sessionId: input.toSessionId, copiedFromSessionId: input.fromSessionId },
      });
    });
    return this.list(classId, input.toSessionId);
  }

  private async removeSubjects(
    tx: Tx,
    auth: AuthContext,
    classId: string,
    sessionId: string,
    subjectIds: string[],
    force: boolean,
  ): Promise<void> {
    const withResults = await this.results.subjectsWithResults(tx, {
      classId,
      sessionId,
      subjectIds,
    });
    if (withResults.length > 0) {
      if (!force) {
        const names = await tx.subject.findMany({ where: { id: { in: withResults } } });
        throw new AppException(
          409,
          ErrorCode.SUBJECT_HAS_RESULTS,
          `Scores have been entered for ${names.map((s) => s.name).join(', ')}. Confirm to remove them anyway.`,
          names.map((s) => ({ path: ['subjects', s.id], message: s.name })),
        );
      }
      await this.results.softDeleteForSubjects(tx, actorOf(auth), {
        classId,
        sessionId,
        subjectIds: withResults,
      });
    }
    await tx.subjectGroupMember.deleteMany({
      where: { subjectId: { in: subjectIds }, group: { classId, sessionId } },
    });
    await tx.studentSubject.deleteMany({
      where: { subjectId: { in: subjectIds }, enrollment: { classId, sessionId } },
    });
    await endTeachingAssignments(
      tx,
      this.audit,
      actorOf(auth),
      { classId, sessionId, subjectId: { in: subjectIds } },
      { reason: 'subject removed from class' },
    );
    await tx.classSubject.deleteMany({
      where: { classId, sessionId, subjectId: { in: subjectIds } },
    });
  }

  // ------------------------------------------------------------------------- subject groups

  async listGroups(
    classId: string,
    sessionId: string | undefined,
  ): Promise<{ items: SubjectGroup[] }> {
    await this.findClass(this.prisma, classId);
    const session = await this.academic.resolveSession(this.prisma, sessionId);
    const rows = await this.prisma.subjectGroup.findMany({
      where: { classId, sessionId: session.id },
      include: groupInclude,
      orderBy: { name: 'asc' },
    });
    return { items: rows.map(toGroup) };
  }

  async createGroup(classId: string, input: CreateSubjectGroupRequest): Promise<SubjectGroup> {
    const id = await this.prisma.$transaction(async (tx) => {
      const schoolClass = await this.findClass(tx, classId);
      assertSs(schoolClass);
      await this.academic.requireSession(tx, input.sessionId);
      await this.assertGroupNameFree(tx, classId, input.sessionId, input.name);
      await this.assertGroupMembers(tx, classId, input.sessionId, input.subjectIds);
      const group = await tx.subjectGroup.create({
        data: {
          classId,
          sessionId: input.sessionId,
          name: input.name,
          members: { create: input.subjectIds.map((subjectId) => ({ subjectId })) },
        },
      });
      return group.id;
    });
    return this.getGroup(id);
  }

  async updateGroup(id: string, input: UpdateSubjectGroupRequest): Promise<SubjectGroup> {
    await this.prisma.$transaction(async (tx) => {
      const group = await tx.subjectGroup.findUnique({ where: { id } });
      if (!group) throw notFound();
      if (input.name !== undefined && input.name !== group.name) {
        await this.assertGroupNameFree(tx, group.classId, group.sessionId, input.name, id);
        await tx.subjectGroup.update({ where: { id }, data: { name: input.name } });
      }
      if (input.subjectIds !== undefined) {
        await this.assertGroupMembers(tx, group.classId, group.sessionId, input.subjectIds, id);
        await tx.subjectGroupMember.deleteMany({ where: { groupId: id } });
        await tx.subjectGroupMember.createMany({
          data: input.subjectIds.map((subjectId) => ({ groupId: id, subjectId })),
        });
      }
    });
    return this.getGroup(id);
  }

  async deleteGroup(id: string): Promise<void> {
    const group = await this.prisma.subjectGroup.findUnique({ where: { id } });
    if (!group) throw notFound();
    await this.prisma.subjectGroup.delete({ where: { id } });
  }

  private async getGroup(id: string): Promise<SubjectGroup> {
    const row = await this.prisma.subjectGroup.findUnique({ where: { id }, include: groupInclude });
    if (!row) throw notFound();
    return toGroup(row);
  }

  private async assertGroupNameFree(
    tx: Tx,
    classId: string,
    sessionId: string,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    const clash = await tx.subjectGroup.findFirst({
      where: {
        classId,
        sessionId,
        name: { equals: name, mode: 'insensitive' },
        id: exceptId ? { not: exceptId } : undefined,
      },
    });
    if (clash) throw duplicateField('name', `This class already has a group called ${clash.name}.`);
  }

  /** Members must be in the class's list for the session and in no other group of it. */
  private async assertGroupMembers(
    tx: Tx,
    classId: string,
    sessionId: string,
    subjectIds: string[],
    exceptGroupId?: string,
  ): Promise<void> {
    const listed = await tx.classSubject.findMany({
      where: { classId, sessionId, subjectId: { in: subjectIds } },
    });
    const listedIds = new Set(listed.map((r) => r.subjectId));
    for (const [index, subjectId] of subjectIds.entries()) {
      if (!listedIds.has(subjectId)) {
        throw invalid('Add the subject to the class for this session first.', [
          'subjectIds',
          index,
        ]);
      }
    }
    const taken = await tx.subjectGroupMember.findMany({
      where: {
        subjectId: { in: subjectIds },
        group: { classId, sessionId, id: exceptGroupId ? { not: exceptGroupId } : undefined },
      },
      include: { subject: true, group: true },
    });
    if (taken.length > 0) {
      throw new AppException(
        409,
        ErrorCode.CONFLICT,
        `${taken[0]!.subject.name} is already in the group ${taken[0]!.group.name}.`,
        taken.map((m) => ({
          path: ['subjectIds', subjectIds.indexOf(m.subjectId)],
          message: `Already in ${m.group.name}.`,
        })),
      );
    }
  }

  private async findClass(db: Db, classId: string): Promise<ClassRow> {
    const row = await db.schoolClass.findUnique({ where: { id: classId } });
    if (!row) throw notFound();
    return row;
  }
}

function assertSs(schoolClass: ClassRow): void {
  if (schoolClass.level !== 'SSS') {
    throw new AppException(
      400,
      ErrorCode.BAD_REQUEST,
      'Subject groups are only for SS classes. Other classes offer every class subject.',
    );
  }
}

function toGroup(row: {
  id: string;
  classId: string;
  sessionId: string;
  name: string;
  members: { subject: { id: string; name: string } }[];
}): SubjectGroup {
  return {
    id: row.id,
    classId: row.classId,
    sessionId: row.sessionId,
    name: row.name,
    subjects: row.members.map((m) => ({ id: m.subject.id, name: m.subject.name })),
  };
}
