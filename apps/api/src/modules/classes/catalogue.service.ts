import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  type ClassListQuery,
  type CreateClassRequest,
  type CreateSubjectRequest,
  type Department,
  type DepartmentListQuery,
  type DepartmentRequest,
  ErrorCode,
  type Paginated,
  type SchoolClass,
  type Subject,
  type SubjectListQuery,
  toSkipTake,
  type UpdateClassRequest,
  type UpdateSubjectRequest,
} from '@asafa/shared';
import {
  type Prisma,
  type SchoolClass as ClassRow,
  type Subject as SubjectRow,
} from '../../generated/prisma/client';
import { type AuthContext } from '../../common/http/auth-context';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { actorOf } from '../academic/academic.util';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import { duplicateField } from '../users/user-accounts.service';

export const toSchoolClass = (row: ClassRow): SchoolClass => ({
  id: row.id,
  name: row.name,
  level: row.level,
  sortOrder: row.sortOrder,
  isActive: row.isActive,
});

export const toSubject = (row: SubjectRow): Subject => ({
  id: row.id,
  name: row.name,
  code: row.code,
  isActive: row.isActive,
});

const insensitive = (value: string) => ({ equals: value, mode: 'insensitive' as const });

/**
 * Classes, departments and the subject catalogue (BE-2.2). Deactivated classes and subjects
 * stay in history but drop out of pickers (`?active=true`). A class or department added by
 * mistake, and never used, can be deleted (ADR-0025).
 */
@Injectable()
export class CatalogueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------------------- classes

  async listClasses(query: ClassListQuery): Promise<Paginated<SchoolClass>> {
    const where: Prisma.SchoolClassWhereInput = {
      isActive: query.active,
      level: query.level,
      name: query.q ? { contains: query.q, mode: 'insensitive' } : undefined,
    };
    const [rows, total] = await Promise.all([
      this.prisma.schoolClass.findMany({
        where,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        ...toSkipTake(query),
      }),
      this.prisma.schoolClass.count({ where }),
    ]);
    return { items: rows.map(toSchoolClass), page: query.page, pageSize: query.pageSize, total };
  }

  async createClass(input: CreateClassRequest): Promise<SchoolClass> {
    await this.assertClassNameFree(input.name);
    return toSchoolClass(await this.prisma.schoolClass.create({ data: input }));
  }

  /** A class's level cannot change once students are enrolled (it decides subject rules). */
  async updateClass(id: string, input: UpdateClassRequest): Promise<SchoolClass> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.schoolClass.findUnique({ where: { id } });
      if (!current) throw notFound();
      if (input.name !== undefined && input.name.toLowerCase() !== current.name.toLowerCase()) {
        await this.assertClassNameFree(input.name, id);
      }
      if (input.level !== undefined && input.level !== current.level) {
        const enrolled = await tx.enrollment.count({ where: { classId: id } });
        if (enrolled > 0) {
          throw new AppException(
            409,
            ErrorCode.CONFLICT,
            'Students are enrolled in this class, so its level cannot change. Create a new class instead.',
          );
        }
      }
      return toSchoolClass(await tx.schoolClass.update({ where: { id }, data: input }));
    });
  }

  /**
   * ADR-0025: deletes a class that was never used: no student was ever placed in it, no
   * results were published for it and no promotion decision sends students into it. Its setup
   * (subjects, subject groups, teachers, a never-published publication row) goes with it. A class that was used is deactivated instead.
   */
  async deleteClass(auth: AuthContext, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Locked first: a student placed in the class at the same moment waits, then is refused.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "SchoolClass" WHERE id = ${id}::uuid FOR UPDATE`;
      if (locked.length === 0) throw notFound();
      const row = await tx.schoolClass.findUniqueOrThrow({
        where: { id },
        include: {
          _count: {
            select: {
              enrollments: true,
              promotionNextClass: true,
              classSubjects: true,
              subjectGroups: true,
              teachingAssignments: true,
              classTeacherAssignments: true,
            },
          },
        },
      });
      const used = row._count;
      // A version-0 row was never published: an edit window opened on an empty class makes one.
      const published = await tx.resultPublication.count({
        where: { classId: id, version: { gt: 0 } },
      });
      const reason =
        used.enrollments > 0
          ? 'Students have been placed in it'
          : published > 0
            ? 'Results have been published for it'
            : used.promotionNextClass > 0
              ? 'A promotion moves students into it'
              : null;
      if (reason) {
        throw new AppException(
          409,
          ErrorCode.CONFLICT,
          `${reason}, so ${row.name} cannot be deleted. Deactivate it instead.`,
        );
      }
      await tx.teachingAssignment.deleteMany({ where: { classId: id } });
      await tx.classTeacherAssignment.deleteMany({ where: { classId: id } });
      await tx.subjectGroup.deleteMany({ where: { classId: id } }); // members cascade
      await tx.classSubject.deleteMany({ where: { classId: id } });
      await tx.resultPublication.deleteMany({ where: { classId: id } });
      await tx.schoolClass.delete({ where: { id } });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.CLASS_DELETED,
        entityType: AuditEntity.SCHOOL_CLASS,
        entityId: id,
        before: {
          name: row.name,
          level: row.level,
          sortOrder: row.sortOrder,
          isActive: row.isActive,
          subjects: used.classSubjects,
          subjectGroups: used.subjectGroups,
          teachingAssignments: used.teachingAssignments,
          classTeacherAssignments: used.classTeacherAssignments,
        },
      });
    });
  }

  private async assertClassNameFree(name: string, exceptId?: string): Promise<void> {
    const clash = await this.prisma.schoolClass.findFirst({
      where: { name: insensitive(name), id: exceptId ? { not: exceptId } : undefined },
    });
    if (clash) throw duplicateField('name', `A class called ${clash.name} already exists.`);
  }

  // --------------------------------------------------------------------------- departments

  async listDepartments(query: DepartmentListQuery): Promise<Paginated<Department>> {
    const [rows, total] = await Promise.all([
      this.prisma.department.findMany({ orderBy: { name: 'asc' }, ...toSkipTake(query) }),
      this.prisma.department.count(),
    ]);
    return {
      items: rows.map((row) => ({ id: row.id, name: row.name })),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async createDepartment(input: DepartmentRequest): Promise<Department> {
    await this.assertDepartmentNameFree(input.name);
    const row = await this.prisma.department.create({ data: input });
    return { id: row.id, name: row.name };
  }

  async updateDepartment(id: string, input: DepartmentRequest): Promise<Department> {
    const current = await this.prisma.department.findUnique({ where: { id } });
    if (!current) throw notFound();
    await this.assertDepartmentNameFree(input.name, id);
    const row = await this.prisma.department.update({ where: { id }, data: input });
    return { id: row.id, name: row.name };
  }

  /** ADR-0025: a department no student was ever placed in can be deleted; one in use cannot. */
  async deleteDepartment(auth: AuthContext, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Department" WHERE id = ${id}::uuid FOR UPDATE`;
      if (locked.length === 0) throw notFound();
      const row = await tx.department.findUniqueOrThrow({
        where: { id },
        include: { _count: { select: { enrollments: true } } },
      });
      if (row._count.enrollments > 0) {
        const n = row._count.enrollments;
        throw new AppException(
          409,
          ErrorCode.CONFLICT,
          `${n} ${n === 1 ? 'class place uses' : 'class places use'} ${row.name}, so it cannot be deleted. Rename it instead, or move those students to another department first.`,
        );
      }
      await tx.department.delete({ where: { id } });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.DEPARTMENT_DELETED,
        entityType: AuditEntity.DEPARTMENT,
        entityId: id,
        before: { name: row.name },
      });
    });
  }

  private async assertDepartmentNameFree(name: string, exceptId?: string): Promise<void> {
    const clash = await this.prisma.department.findFirst({
      where: { name: insensitive(name), id: exceptId ? { not: exceptId } : undefined },
    });
    if (clash) throw duplicateField('name', `A department called ${clash.name} already exists.`);
  }

  // ------------------------------------------------------------------------------ subjects

  async listSubjects(query: SubjectListQuery): Promise<Paginated<Subject>> {
    const where: Prisma.SubjectWhereInput = {
      isActive: query.active,
      OR: query.q
        ? [
            { name: { contains: query.q, mode: 'insensitive' } },
            { code: { startsWith: query.q.toUpperCase() } },
          ]
        : undefined,
    };
    const [rows, total] = await Promise.all([
      this.prisma.subject.findMany({ where, orderBy: { name: 'asc' }, ...toSkipTake(query) }),
      this.prisma.subject.count({ where }),
    ]);
    return { items: rows.map(toSubject), page: query.page, pageSize: query.pageSize, total };
  }

  async createSubject(input: CreateSubjectRequest): Promise<Subject> {
    await this.assertSubjectFree(input);
    return toSubject(await this.prisma.subject.create({ data: input }));
  }

  async updateSubject(id: string, input: UpdateSubjectRequest): Promise<Subject> {
    const current = await this.prisma.subject.findUnique({ where: { id } });
    if (!current) throw notFound();
    await this.assertSubjectFree(input, id);
    return toSubject(await this.prisma.subject.update({ where: { id }, data: input }));
  }

  private async assertSubjectFree(
    input: { name?: string; code?: string | null },
    exceptId?: string,
  ): Promise<void> {
    const notSelf = exceptId ? { not: exceptId } : undefined;
    if (input.name !== undefined) {
      const clash = await this.prisma.subject.findFirst({
        where: { name: insensitive(input.name), id: notSelf },
      });
      if (clash) throw duplicateField('name', `A subject called ${clash.name} already exists.`);
    }
    if (input.code) {
      const clash = await this.prisma.subject.findFirst({
        where: { code: input.code, id: notSelf },
      });
      if (clash) throw duplicateField('code', `${clash.name} already uses the code ${input.code}.`);
    }
  }
}
