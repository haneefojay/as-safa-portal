import { AuditEntity, CLASS_LEVEL_LABELS, type ClassLevel } from '@asafa/shared';
import { type PrismaService } from '../../infra/prisma/prisma.service';

type Target = { entityType: string; entityId: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const person = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;
const term = (t: { name: string; session: { name: string } }) => `${t.name}, ${t.session.name}`;

/** Key of a label in the map returned by `auditEntityLabels`. */
export const labelKey = (entityType: string, entityId: string) => `${entityType}:${entityId}`;

/**
 * Readable names for the records a page of audit entries is about ("Aisha Bello
 * (ASA/2026/001)", "Mathematics, JSS1 A: Aisha Bello"), so the log says who or what without
 * opening each record. One query per entity type present on the page; records that no longer
 * exist, and types with nothing to name, get no label.
 */
export async function auditEntityLabels(
  prisma: PrismaService,
  rows: Target[],
): Promise<Map<string, string>> {
  const ids = new Map<string, Set<string>>();
  for (const { entityType, entityId } of rows) {
    if (!entityId) continue;
    if (!ids.has(entityType)) ids.set(entityType, new Set());
    ids.get(entityType)?.add(entityId);
  }
  const uuids = (type: string) => [...(ids.get(type) ?? [])].filter((id) => UUID.test(id));
  const labels = new Map<string, string>();
  const put = (type: string, id: string, label: string) => labels.set(labelKey(type, id), label);
  const tasks: Promise<void>[] = [];
  const when = (type: string, load: (in_: string[]) => Promise<void>) => {
    const list = uuids(type);
    if (list.length > 0) tasks.push(load(list));
  };

  when(AuditEntity.USER, async (in_) => {
    const users = await prisma.user.findMany({
      where: { id: { in: in_ } },
      select: { id: true, displayName: true, loginId: true },
    });
    for (const u of users) put(AuditEntity.USER, u.id, u.displayName ?? u.loginId);
  });

  when(AuditEntity.STUDENT, async (in_) => {
    const students = await prisma.student.findMany({
      where: { id: { in: in_ } },
      select: { id: true, firstName: true, lastName: true, admissionNumber: true },
    });
    for (const s of students) {
      put(AuditEntity.STUDENT, s.id, `${person(s)} (${s.admissionNumber})`);
    }
  });

  when(AuditEntity.TEACHER, async (in_) => {
    const teachers = await prisma.teacher.findMany({
      where: { id: { in: in_ } },
      select: { id: true, firstName: true, lastName: true, user: { select: { loginId: true } } },
    });
    // The Teacher ID is the teacher's Login ID (ADR-0006).
    for (const t of teachers) put(AuditEntity.TEACHER, t.id, `${person(t)} (${t.user.loginId})`);
  });

  when(AuditEntity.SCHOOL_CLASS, async (in_) => {
    const classes = await prisma.schoolClass.findMany({
      where: { id: { in: in_ } },
      select: { id: true, name: true },
    });
    for (const c of classes) put(AuditEntity.SCHOOL_CLASS, c.id, c.name);
  });

  when(AuditEntity.TERM, async (in_) => {
    const terms = await prisma.term.findMany({
      where: { id: { in: in_ } },
      select: { id: true, name: true, session: { select: { name: true } } },
    });
    for (const t of terms) put(AuditEntity.TERM, t.id, term(t));
  });

  when(AuditEntity.TEACHING_ASSIGNMENT, async (in_) => {
    const assignments = await prisma.teachingAssignment.findMany({
      where: { id: { in: in_ } },
      select: {
        id: true,
        teacher: { select: { firstName: true, lastName: true } },
        schoolClass: { select: { name: true } },
        subject: { select: { name: true } },
      },
    });
    for (const a of assignments) {
      put(
        AuditEntity.TEACHING_ASSIGNMENT,
        a.id,
        `${a.subject.name}, ${a.schoolClass.name}: ${person(a.teacher)}`,
      );
    }
  });

  when(AuditEntity.CLASS_TEACHER_ASSIGNMENT, async (in_) => {
    const roles = await prisma.classTeacherAssignment.findMany({
      where: { id: { in: in_ } },
      select: {
        id: true,
        teacher: { select: { firstName: true, lastName: true } },
        schoolClass: { select: { name: true } },
      },
    });
    for (const r of roles) {
      put(
        AuditEntity.CLASS_TEACHER_ASSIGNMENT,
        r.id,
        `${r.schoolClass.name}: ${person(r.teacher)}`,
      );
    }
  });

  const enrollmentSelect = {
    student: { select: { firstName: true, lastName: true } },
    schoolClass: { select: { name: true } },
  } as const;

  when(AuditEntity.ENROLLMENT, async (in_) => {
    const enrollments = await prisma.enrollment.findMany({
      where: { id: { in: in_ } },
      select: { id: true, ...enrollmentSelect },
    });
    for (const e of enrollments) {
      put(AuditEntity.ENROLLMENT, e.id, `${person(e.student)}, ${e.schoolClass.name}`);
    }
  });

  when(AuditEntity.RESULT, async (in_) => {
    const results = await prisma.result.findMany({
      where: { id: { in: in_ } },
      select: {
        id: true,
        subject: { select: { name: true } },
        enrollment: { select: enrollmentSelect },
      },
    });
    for (const r of results) {
      put(
        AuditEntity.RESULT,
        r.id,
        `${r.subject.name}, ${r.enrollment.schoolClass.name}: ${person(r.enrollment.student)}`,
      );
    }
  });

  when(AuditEntity.TERM_COMMENT, async (in_) => {
    const comments = await prisma.termComment.findMany({
      where: { id: { in: in_ } },
      select: { id: true, enrollment: { select: enrollmentSelect } },
    });
    for (const c of comments) {
      put(
        AuditEntity.TERM_COMMENT,
        c.id,
        `${person(c.enrollment.student)}, ${c.enrollment.schoolClass.name}`,
      );
    }
  });

  when(AuditEntity.RESULT_PUBLICATION, async (in_) => {
    const publications = await prisma.resultPublication.findMany({
      where: { id: { in: in_ } },
      select: {
        id: true,
        schoolClass: { select: { name: true } },
        term: { select: { name: true, session: { select: { name: true } } } },
      },
    });
    for (const p of publications) {
      put(AuditEntity.RESULT_PUBLICATION, p.id, `${p.schoolClass.name}, ${term(p.term)}`);
    }
  });

  when(AuditEntity.PARENT_LINK, async (in_) => {
    const links = await prisma.parentLink.findMany({
      where: { id: { in: in_ } },
      select: {
        id: true,
        enrollment: { select: enrollmentSelect },
        term: { select: { name: true, session: { select: { name: true } } } },
      },
    });
    for (const l of links) {
      put(
        AuditEntity.PARENT_LINK,
        l.id,
        `${person(l.enrollment.student)}, ${l.enrollment.schoolClass.name}, ${term(l.term)}`,
      );
    }
  });

  when(AuditEntity.ANNOUNCEMENT, async (in_) => {
    const announcements = await prisma.announcement.findMany({
      where: { id: { in: in_ } },
      select: { id: true, message: true },
    });
    for (const a of announcements) {
      const text = a.message.length > 60 ? `${a.message.slice(0, 57)}...` : a.message;
      put(AuditEntity.ANNOUNCEMENT, a.id, `"${text}"`);
    }
  });

  when(AuditEntity.IMPORT_BATCH, async (in_) => {
    const batches = await prisma.importBatch.findMany({
      where: { id: { in: in_ } },
      select: { id: true, fileName: true },
    });
    for (const b of batches) put(AuditEntity.IMPORT_BATCH, b.id, b.fileName);
  });

  // Grade bands are keyed by level ("JSS"), settings by their key ("logo"): no lookup needed.
  for (const level of ids.get(AuditEntity.GRADE_BAND) ?? []) {
    const label = CLASS_LEVEL_LABELS[level as ClassLevel] as string | undefined;
    if (label) put(AuditEntity.GRADE_BAND, level, label);
  }
  for (const key of ids.get(AuditEntity.SCHOOL_SETTING) ?? []) {
    if (!UUID.test(key)) put(AuditEntity.SCHOOL_SETTING, key, key);
  }

  await Promise.all(tasks);
  return labels;
}
