import { randomInt } from 'node:crypto';
import { DiscoveryModule } from '@nestjs/core';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { scanRoutes } from '../src/common/testing/route-scan';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import {
  addClassSubjects,
  createClass,
  createDepartment,
  createSession,
  createStudentUser,
  createSubject,
  createTeacherUser,
  createUser,
  enroll,
} from './utils/fixtures';
import { api, CSRF, sessionCookieFrom } from './utils/http';
import { resetDatabase } from './utils/reset-database';

/**
 * ADR-0017 access matrix: every protected BE-1 to BE-9 endpoint as every role. `ok` means the role
 * got past authentication, authorisation and scope (any status but 401/403/404); `403` is a
 * role refusal; `404` is out of scope (never confirm existence); `401` is no session.
 */
type Actor = 'anonymous' | 'student' | 'otherStudent' | 'teacher' | 'admin' | 'superAdmin';
type Expect = 'ok' | 401 | 403 | 404;
const ACTORS: Actor[] = ['anonymous', 'student', 'otherStudent', 'teacher', 'admin', 'superAdmin'];

interface Ids {
  ownStudent: string;
  victimStudent: string;
  victimTeacher: string;
  victimAdmin: string;
  session: string;
  term: string;
  ssClass: string;
  subject: string;
  department: string;
  enrollment: string;
  assignment: string;
  importBatch: string;
  /** A well-formed id that matches nothing (for DELETE, so every role sees the same row). */
  missing: string;
}

interface Row {
  method: 'get' | 'post' | 'patch' | 'put' | 'delete';
  path: (ids: Ids) => string;
  body?: object;
  upload?: boolean;
  expect: Partial<Record<Actor, Expect>> & { default: Expect };
}

const ADMINS_ONLY = { admin: 'ok', superAdmin: 'ok', default: 403 } as const;
const SUPER_ONLY = { superAdmin: 'ok', default: 403 } as const;
const LOGGED_IN = { default: 'ok' } as const;

const studentBody = (n: number) => ({
  studentNumber: `MX-${n}`,
  admissionNumber: `MX/ADM/${n}`,
  firstName: 'Matrix',
  lastName: 'Student',
  dateOfBirth: '2013-01-15',
  parentPhone: '08031112222',
  homeAddress: '1 Test Road, Igbesa',
  stateOfOrigin: 'Ogun',
});

const placeholderIds: Ids = {
  ownStudent: ':ownStudent',
  victimStudent: ':student',
  victimTeacher: ':teacher',
  victimAdmin: ':admin',
  session: ':session',
  term: ':term',
  ssClass: ':class',
  subject: ':subject',
  department: ':department',
  enrollment: ':enrollment',
  assignment: ':assignment',
  importBatch: ':import',
  missing: ':missing',
};

const MISSING_ID = '6f1c1e9e-8f7a-4b5c-9d2e-0a1b2c3d4e5f';

const ROWS: Row[] = [
  { method: 'get', path: () => '/auth/me', expect: LOGGED_IN },
  {
    method: 'post',
    path: () => '/auth/change-password',
    body: { currentPassword: 'x', newPassword: 'short', confirmPassword: 'short' },
    expect: LOGGED_IN,
  },
  { method: 'get', path: () => '/audit-logs', expect: ADMINS_ONLY },

  { method: 'get', path: () => '/admins', expect: SUPER_ONLY },
  {
    method: 'post',
    path: () => '/admins',
    body: { username: 'matrix.admin', displayName: 'Matrix' },
    expect: SUPER_ONLY,
  },
  {
    method: 'patch',
    path: (ids) => `/admins/${ids.victimAdmin}`,
    body: { displayName: 'Renamed' },
    expect: SUPER_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/admins/${ids.victimAdmin}/reset-password`,
    expect: SUPER_ONLY,
  },
  { method: 'post', path: (ids) => `/admins/${ids.victimAdmin}/revoke`, expect: SUPER_ONLY },
  { method: 'post', path: (ids) => `/admins/${ids.victimAdmin}/restore`, expect: SUPER_ONLY },

  { method: 'get', path: () => '/students', expect: ADMINS_ONLY },
  {
    method: 'post',
    path: () => '/students',
    body: { ...studentBody(1), classId: MISSING_ID },
    expect: ADMINS_ONLY,
  },
  { method: 'get', path: (ids) => `/students/${ids.victimStudent}`, expect: ADMINS_ONLY },
  {
    method: 'patch',
    path: (ids) => `/students/${ids.victimStudent}`,
    body: { homeAddress: '2 New Road' },
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/students/${ids.victimStudent}/reset-password`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/students/${ids.victimStudent}/clear-lockout`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/students/${ids.victimStudent}/deactivate`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/students/${ids.victimStudent}/reactivate`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'put',
    path: (ids) => `/students/${ids.victimStudent}/photo`,
    upload: true,
    expect: ADMINS_ONLY,
  },
  { method: 'delete', path: (ids) => `/students/${ids.victimStudent}/photo`, expect: ADMINS_ONLY },
  // ADR-0024: permanent delete is Super Admin only (missing id: no role deletes a real row).
  {
    method: 'delete',
    path: (ids) => `/students/${ids.missing}`,
    expect: { superAdmin: 404, default: 403 },
  },
  {
    method: 'get',
    path: (ids) => `/students/${ids.ownStudent}/photo`,
    expect: { student: 'ok', otherStudent: 404, admin: 'ok', superAdmin: 'ok', default: 403 },
  },
  {
    method: 'get',
    path: () => '/me/student',
    expect: { student: 'ok', otherStudent: 'ok', default: 403 },
  },

  { method: 'get', path: () => '/teachers', expect: ADMINS_ONLY },
  {
    method: 'post',
    path: () => '/teachers',
    body: {
      teacherNumber: 'MX-T1',
      firstName: 'Matrix',
      lastName: 'Teacher',
      phone: '08059998888',
    },
    expect: ADMINS_ONLY,
  },
  { method: 'get', path: (ids) => `/teachers/${ids.victimTeacher}`, expect: ADMINS_ONLY },
  {
    method: 'patch',
    path: (ids) => `/teachers/${ids.victimTeacher}`,
    body: { lastName: 'Renamed' },
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/teachers/${ids.victimTeacher}/reset-password`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/teachers/${ids.victimTeacher}/clear-lockout`,
    expect: ADMINS_ONLY,
  },
  { method: 'post', path: (ids) => `/teachers/${ids.victimTeacher}/revoke`, expect: ADMINS_ONLY },
  { method: 'post', path: (ids) => `/teachers/${ids.victimTeacher}/restore`, expect: ADMINS_ONLY },
  { method: 'get', path: () => '/me/teacher', expect: { teacher: 'ok', default: 403 } },

  // BE-2.1 sessions and terms
  { method: 'get', path: () => '/sessions', expect: ADMINS_ONLY },
  {
    method: 'post',
    path: () => '/sessions',
    body: { name: '2030/2031', startDate: '2030-09-01', endDate: '2031-07-31' },
    expect: ADMINS_ONLY,
  },
  {
    method: 'patch',
    path: (ids) => `/sessions/${ids.session}`,
    body: { endDate: '2027-07-30' },
    expect: ADMINS_ONLY,
  },
  {
    method: 'patch',
    path: (ids) => `/terms/${ids.term}`,
    body: { nextTermBegins: '2027-01-05' },
    expect: ADMINS_ONLY,
  },
  { method: 'post', path: (ids) => `/terms/${ids.term}/activate`, expect: ADMINS_ONLY },
  { method: 'get', path: () => '/academic-context', expect: LOGGED_IN },

  // BE-2.2 classes, departments, subjects, groups
  { method: 'get', path: () => '/classes', expect: ADMINS_ONLY },
  {
    method: 'post',
    path: () => '/classes',
    body: { name: 'Matrix Class', level: 'JSS', sortOrder: 99 },
    expect: ADMINS_ONLY,
  },
  {
    method: 'patch',
    path: (ids) => `/classes/${ids.ssClass}`,
    body: { sortOrder: 31 },
    expect: ADMINS_ONLY,
  },
  { method: 'get', path: () => '/departments', expect: ADMINS_ONLY },
  { method: 'post', path: () => '/departments', body: { name: 'Matrix' }, expect: ADMINS_ONLY },
  {
    method: 'patch',
    path: (ids) => `/departments/${ids.department}`,
    body: { name: 'Science' },
    expect: ADMINS_ONLY,
  },
  // ADR-0025: deletes of a class or department added by mistake.
  {
    method: 'delete',
    path: (ids) => `/classes/${ids.missing}`,
    expect: { superAdmin: 404, default: 403 },
  },
  {
    method: 'delete',
    path: (ids) => `/departments/${ids.missing}`,
    expect: { admin: 404, superAdmin: 404, default: 403 },
  },
  { method: 'get', path: () => '/subjects', expect: ADMINS_ONLY },
  {
    method: 'post',
    path: () => '/subjects',
    body: { name: 'Matrix Studies' },
    expect: ADMINS_ONLY,
  },
  {
    method: 'patch',
    path: (ids) => `/subjects/${ids.subject}`,
    body: { name: 'Chemistry' },
    expect: ADMINS_ONLY,
  },
  { method: 'get', path: (ids) => `/classes/${ids.ssClass}/subjects`, expect: ADMINS_ONLY },
  {
    method: 'put',
    path: (ids) => `/classes/${ids.ssClass}/subjects`,
    body: { sessionId: MISSING_ID, subjects: [] },
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/classes/${ids.ssClass}/subjects/copy-from`,
    body: { fromSessionId: MISSING_ID, toSessionId: MISSING_ID.replace('6f', '7f') },
    expect: ADMINS_ONLY,
  },
  { method: 'get', path: (ids) => `/classes/${ids.ssClass}/subject-groups`, expect: ADMINS_ONLY },
  {
    method: 'post',
    path: (ids) => `/classes/${ids.ssClass}/subject-groups`,
    body: { sessionId: MISSING_ID, name: 'G', subjectIds: [MISSING_ID] },
    expect: ADMINS_ONLY,
  },
  {
    method: 'patch',
    path: (ids) => `/subject-groups/${ids.missing}`,
    body: { name: 'G' },
    expect: { admin: 404, superAdmin: 404, default: 403 },
  },
  {
    method: 'delete',
    path: (ids) => `/subject-groups/${ids.missing}`,
    expect: { admin: 404, superAdmin: 404, default: 403 },
  },

  // BE-2.3 assignments
  { method: 'get', path: () => '/teaching-assignments', expect: ADMINS_ONLY },
  {
    method: 'post',
    path: () => '/teaching-assignments',
    body: {
      teacherId: MISSING_ID,
      classId: MISSING_ID,
      subjectId: MISSING_ID,
      sessionId: MISSING_ID,
    },
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: () => '/teaching-assignments/bulk',
    body: {
      teacherId: MISSING_ID,
      sessionId: MISSING_ID,
      items: [{ classId: MISSING_ID, subjectId: MISSING_ID }],
    },
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/teaching-assignments/${ids.assignment}/end`,
    expect: ADMINS_ONLY,
  },
  { method: 'get', path: (ids) => `/classes/${ids.ssClass}/class-teacher`, expect: ADMINS_ONLY },
  {
    method: 'put',
    path: (ids) => `/classes/${ids.ssClass}/class-teacher`,
    body: { teacherId: null, sessionId: MISSING_ID },
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/teachers/${ids.victimTeacher}/handover`,
    body: { toTeacherId: MISSING_ID, sessionId: MISSING_ID },
    expect: ADMINS_ONLY,
  },
  { method: 'get', path: () => '/me/assignments', expect: { teacher: 'ok', default: 403 } },
  { method: 'get', path: () => '/me/class-teacher', expect: { teacher: 'ok', default: 403 } },
  {
    // The matrix teacher has no assignment in this class: out of scope, so 404.
    method: 'get',
    path: (ids) => `/me/classes/${ids.ssClass}/students`,
    expect: { teacher: 404, default: 403 },
  },

  // BE-2.4 enrollments and SS subjects. Teachers cannot read any class's student list.
  { method: 'get', path: (ids) => `/classes/${ids.ssClass}/students`, expect: ADMINS_ONLY },
  {
    method: 'post',
    path: () => '/enrollments',
    body: { studentId: MISSING_ID, sessionId: MISSING_ID, classId: MISSING_ID },
    expect: ADMINS_ONLY,
  },
  {
    method: 'patch',
    path: (ids) => `/enrollments/${ids.enrollment}`,
    body: { departmentId: MISSING_ID },
    expect: ADMINS_ONLY,
  },
  { method: 'get', path: (ids) => `/enrollments/${ids.enrollment}/subjects`, expect: ADMINS_ONLY },
  {
    method: 'put',
    path: (ids) => `/enrollments/${ids.enrollment}/subjects`,
    body: { subjectIds: [] },
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/enrollments/${ids.enrollment}/subjects/copy-previous`,
    body: {},
    expect: ADMINS_ONLY,
  },
  { method: 'get', path: (ids) => `/classes/${ids.ssClass}/subject-matrix`, expect: ADMINS_ONLY },
  {
    method: 'put',
    path: (ids) => `/classes/${ids.ssClass}/subject-matrix`,
    body: { sessionId: MISSING_ID, rows: [{ enrollmentId: MISSING_ID, subjectIds: [] }] },
    expect: ADMINS_ONLY,
  },

  // BE-3 imports. Uploads send no file (400 for admins); commit sends no Idempotency-Key (400),
  // so nothing is staged or written. The batch is created directly in beforeAll.
  { method: 'get', path: () => '/imports/templates/students.xlsx', expect: ADMINS_ONLY },
  { method: 'get', path: () => '/imports/templates/teachers.xlsx', expect: ADMINS_ONLY },
  { method: 'post', path: () => '/imports/students', expect: ADMINS_ONLY },
  { method: 'post', path: () => '/imports/teachers', expect: ADMINS_ONLY },
  { method: 'get', path: () => '/imports', expect: ADMINS_ONLY },
  { method: 'get', path: (ids) => `/imports/${ids.importBatch}`, expect: ADMINS_ONLY },
  { method: 'get', path: (ids) => `/imports/${ids.importBatch}/errors.xlsx`, expect: ADMINS_ONLY },
  {
    method: 'delete',
    path: (ids) => `/imports/${ids.missing}`,
    expect: { admin: 404, superAdmin: 404, default: 403 },
  },
  {
    method: 'post',
    path: (ids) => `/imports/${ids.importBatch}/commit`,
    body: { mode: 'create-only' },
    expect: ADMINS_ONLY,
  },
  {
    method: 'get',
    path: (ids) => `/imports/${ids.importBatch}/credentials.zip`,
    expect: ADMINS_ONLY,
  },

  // BE-4.1 settings and grade bands. Bodies are invalid (400 for admins), so nothing changes.
  { method: 'get', path: () => '/settings', expect: ADMINS_ONLY },
  { method: 'patch', path: () => '/settings', body: {}, expect: ADMINS_ONLY },
  { method: 'put', path: () => '/settings/logo', expect: ADMINS_ONLY },
  {
    method: 'get',
    path: () => '/grade-bands',
    expect: { teacher: 'ok', admin: 'ok', superAdmin: 'ok', default: 403 },
  },
  { method: 'put', path: () => '/grade-bands', body: {}, expect: ADMINS_ONLY },

  // BE-4.2 score sheets. The matrix teacher has no assignment: 404 (never confirm the sheet).
  {
    method: 'get',
    path: (ids) =>
      `/score-sheets?classId=${ids.ssClass}&subjectId=${ids.subject}&termId=${ids.term}`,
    expect: { teacher: 404, admin: 'ok', superAdmin: 'ok', default: 403 },
  },
  {
    method: 'put',
    path: () => '/score-sheets',
    body: { classId: MISSING_ID, subjectId: MISSING_ID, termId: MISSING_ID, rows: [] },
    expect: { teacher: 'ok', default: 403 },
  },

  // BE-4.3 comments. The matrix teacher is not a class teacher: 404.
  {
    method: 'get',
    path: (ids) => `/classes/${ids.ssClass}/terms/${ids.term}/comments`,
    expect: { teacher: 404, admin: 'ok', superAdmin: 'ok', default: 403 },
  },
  {
    method: 'put',
    path: (ids) => `/classes/${ids.ssClass}/terms/${ids.term}/comments`,
    body: { rows: [{ enrollmentId: MISSING_ID, classTeacherComment: 'x' }] },
    expect: { teacher: 404, default: 403 },
  },
  {
    method: 'put',
    path: (ids) => `/classes/${ids.ssClass}/terms/${ids.term}/principal-comments`,
    body: { rows: [] },
    expect: ADMINS_ONLY,
  },
  // BE-5.4 attendance and ratings (conduct). Same scope as comments: class teacher only.
  {
    method: 'get',
    path: (ids) => `/classes/${ids.ssClass}/terms/${ids.term}/conduct`,
    expect: { teacher: 404, admin: 'ok', superAdmin: 'ok', default: 403 },
  },
  {
    method: 'put',
    path: (ids) => `/classes/${ids.ssClass}/terms/${ids.term}/conduct`,
    body: {
      rows: [
        {
          enrollmentId: MISSING_ID,
          daysPresent: null,
          punctuality: null,
          neatness: null,
          honesty: null,
          cooperation: null,
          attentiveness: null,
          leadership: null,
        },
      ],
    },
    expect: { teacher: 404, default: 403 },
  },

  // BE-5.4 signatures (ADR-0021). A PUT with no file is a 400 past the role check. Matrix
  // teachers and the head have signatures on file, so the image routes answer.
  { method: 'put', path: () => '/me/signature', expect: { teacher: 'ok', default: 403 } },
  { method: 'get', path: () => '/me/signature/image', expect: { teacher: 'ok', default: 403 } },
  {
    method: 'put',
    path: (ids) => `/teachers/${ids.victimTeacher}/signature`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'get',
    path: (ids) => `/teachers/${ids.victimTeacher}/signature/image`,
    expect: ADMINS_ONLY,
  },
  { method: 'get', path: () => '/settings/head-signature', expect: ADMINS_ONLY },
  { method: 'put', path: () => '/settings/head-signature', expect: ADMINS_ONLY },
  {
    method: 'get',
    path: () => '/settings/head-signature/image',
    expect: ADMINS_ONLY,
  },
  {
    method: 'get',
    path: () => '/comment-bank',
    expect: { teacher: 'ok', admin: 'ok', superAdmin: 'ok', default: 403 },
  },

  // BE-4.4 admin review and report cards. The matrix student's card is another student's: 404.
  { method: 'get', path: (ids) => `/terms/${ids.term}/results-overview`, expect: ADMINS_ONLY },
  {
    method: 'get',
    path: (ids) => `/classes/${ids.ssClass}/terms/${ids.term}/review`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'get',
    path: (ids) => `/report-cards/${ids.enrollment}/${ids.term}`,
    expect: { admin: 'ok', superAdmin: 'ok', student: 404, otherStudent: 404, default: 403 },
  },

  // BE-4.5 publishing. Admins only: teachers cannot publish (brief §4).
  {
    method: 'get',
    path: (ids) => `/classes/${ids.ssClass}/terms/${ids.term}/publication`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/classes/${ids.ssClass}/terms/${ids.term}/publish`,
    body: { notifyParents: false },
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/classes/${ids.ssClass}/terms/${ids.term}/unpublish`,
    body: { reason: 'Matrix check, nothing to undo.' },
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/classes/${ids.ssClass}/terms/${ids.term}/edit-window`,
    body: { until: '2026-01-01T00:00:00.000Z' },
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/terms/${ids.term}/publish-ready`,
    body: { notifyParents: false },
    expect: ADMINS_ONLY,
  },

  // BE-4.6 student results. Nothing is published in the matrix: the card is 404.
  {
    method: 'get',
    path: () => '/me/results',
    expect: { student: 'ok', otherStudent: 'ok', default: 403 },
  },
  {
    method: 'get',
    path: (ids) => `/me/results/${ids.term}`,
    expect: { student: 404, otherStudent: 404, default: 403 },
  },

  // BE-5.1 report card PDFs. Admins: any card (draft watermark). Students: own published only.
  {
    method: 'get',
    path: (ids) => `/report-cards/${ids.enrollment}/${ids.term}/pdf`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'get',
    path: (ids) => `/me/results/${ids.term}/pdf`,
    expect: { student: 404, otherStudent: 404, default: 403 },
  },

  // BE-5.2 whole-class PDF job. A job is visible only to the Admin who started it.
  {
    method: 'post',
    path: (ids) => `/classes/${ids.ssClass}/terms/${ids.term}/report-cards/bulk-pdf`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'get',
    path: (ids) => `/jobs/${ids.missing}`,
    expect: { admin: 404, superAdmin: 404, default: 403 },
  },
  {
    method: 'get',
    path: (ids) => `/jobs/${ids.missing}/download`,
    expect: { admin: 404, superAdmin: 404, default: 403 },
  },

  // BE-9.3 full data export (a job on the `exports` queue, polled through /jobs).
  { method: 'post', path: () => '/exports/full', expect: ADMINS_ONLY },

  // BE-5.3 broadsheet. Q11 default: Admins only.
  {
    method: 'get',
    path: (ids) => `/classes/${ids.ssClass}/terms/${ids.term}/broadsheet`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'get',
    path: (ids) => `/classes/${ids.ssClass}/terms/${ids.term}/broadsheet.xlsx`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'get',
    path: (ids) => `/classes/${ids.ssClass}/terms/${ids.term}/broadsheet.pdf`,
    expect: ADMINS_ONLY,
  },

  // BE-6 SMS, parent links and announcements. Q11 (Haneef, 5 Dec 2026): Admins read the SMS log
  // and announcement history; only the Super Admin sends or retries announcements. Public routes (parent
  // results page, delivery webhook) are tested in parent-links and sms e2e.
  { method: 'get', path: () => '/sms-logs', expect: ADMINS_ONLY },
  {
    method: 'get',
    path: (ids) => `/sms-logs/summary?kind=ANNOUNCEMENT&sourceId=${ids.missing}`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: () => '/sms-logs/retry-failed',
    body: { kind: 'ANNOUNCEMENT', sourceId: MISSING_ID },
    expect: SUPER_ONLY,
  },
  {
    method: 'post',
    path: () => '/sms-logs/retry-failed',
    body: { kind: 'RESULTS_LINK', sourceId: MISSING_ID },
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/sms-logs/${ids.missing}/retry`,
    expect: { admin: 404, superAdmin: 404, default: 403 },
  },
  { method: 'get', path: () => '/sms/balance', expect: ADMINS_ONLY },
  {
    method: 'post',
    path: (ids) => `/enrollments/${ids.enrollment}/terms/${ids.term}/parent-link/resend`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'get',
    path: (ids) => `/classes/${ids.ssClass}/terms/${ids.term}/publication/sms-preview`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: () => '/announcements/preview',
    body: { message: 'Matrix check', audience: { type: 'ALL' } },
    expect: SUPER_ONLY,
  },
  // No Idempotency-Key: the Super Admin gets 400, so nothing is sent.
  {
    method: 'post',
    path: () => '/announcements',
    body: { message: 'Matrix check', audience: { type: 'ALL' }, confirmRecipients: 0 },
    expect: SUPER_ONLY,
  },
  { method: 'get', path: () => '/announcements', expect: ADMINS_ONLY },
  {
    method: 'get',
    path: (ids) => `/announcements/${ids.missing}`,
    expect: { admin: 404, superAdmin: 404, default: 403 },
  },

  // BE-7 promotion and rollover: Admins only. Bodies are invalid for Admins (400), so the
  // matrix records nothing and applies no rollover.
  {
    method: 'get',
    path: (ids) => `/sessions/${ids.session}/promotion/summary`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'get',
    path: (ids) => `/sessions/${ids.session}/promotion?classId=${ids.ssClass}`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'put',
    path: (ids) => `/sessions/${ids.session}/promotion`,
    body: { decisions: [] },
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/sessions/${ids.session}/promotion/mark-all`,
    body: { classId: '00000000-0000-4000-8000-000000000000', outcome: 'PROMOTED' },
    expect: ADMINS_ONLY,
  },
  {
    method: 'get',
    path: (ids) => `/sessions/${ids.session}/rollover/preview?toSessionId=${ids.missing}`,
    expect: ADMINS_ONLY,
  },
  // No Idempotency-Key: Admins get 400.
  {
    method: 'post',
    path: (ids) => `/sessions/${ids.session}/rollover`,
    body: { toSessionId: '00000000-0000-4000-8000-000000000000' },
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/sessions/${ids.session}/assignments/copy-from`,
    body: { fromSessionId: '00000000-0000-4000-8000-000000000000' },
    expect: ADMINS_ONLY,
  },

  // BE-8 website news and enquiries: Admins and the Super Admin (Q20). Bodies are empty or ids
  // missing, so Admins get 400 or 404 and nothing changes. Public routes are tested in the news
  // and enquiries e2e files.
  { method: 'get', path: () => '/news', expect: ADMINS_ONLY },
  { method: 'post', path: () => '/news', body: {}, expect: ADMINS_ONLY },
  { method: 'post', path: () => '/news/images', expect: ADMINS_ONLY },
  {
    method: 'get',
    path: (ids) => `/news/${ids.missing}`,
    expect: { admin: 404, superAdmin: 404, default: 403 },
  },
  {
    method: 'patch',
    path: (ids) => `/news/${ids.missing}`,
    body: { title: 'Matrix' },
    expect: { admin: 404, superAdmin: 404, default: 403 },
  },
  {
    method: 'post',
    path: (ids) => `/news/${ids.missing}/publish`,
    expect: { admin: 404, superAdmin: 404, default: 403 },
  },
  {
    method: 'post',
    path: (ids) => `/news/${ids.missing}/unpublish`,
    expect: { admin: 404, superAdmin: 404, default: 403 },
  },
  {
    method: 'delete',
    path: (ids) => `/news/${ids.missing}`,
    expect: { admin: 404, superAdmin: 404, default: 403 },
  },
  { method: 'get', path: () => '/enquiries', expect: ADMINS_ONLY },
  {
    method: 'patch',
    path: (ids) => `/enquiries/${ids.missing}`,
    body: { status: 'CLOSED' },
    expect: { admin: 404, superAdmin: 404, default: 403 },
  },

  { method: 'post', path: () => '/auth/logout', expect: LOGGED_IN },
];

describe('access matrix (BE-1 to BE-9)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let ids: Ids;
  let photo: Buffer;
  const credentials = new Map<Actor, { loginId: string; password: string }>();

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
    await resetDatabase(prisma);
    await redis.client.flushdb();
    photo = await sharp({ create: { width: 50, height: 50, channels: 3, background: '#036' } })
      .png()
      .toBuffer();

    const student = await createStudentUser(prisma);
    const otherStudent = await createStudentUser(prisma);
    const teacher = await createTeacherUser(prisma);
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const superAdmin = await createUser(prisma, { role: 'SUPER_ADMIN' });
    const victimStudent = await createStudentUser(prisma);
    const victimTeacher = await createTeacherUser(prisma);
    const victimAdmin = await createUser(prisma, { role: 'ADMIN' });
    for (const [actor, user] of [
      ['student', student],
      ['otherStudent', otherStudent],
      ['teacher', teacher],
      ['admin', admin],
      ['superAdmin', superAdmin],
    ] as const) {
      credentials.set(actor, user);
    }
    const session = await createSession(prisma, { current: true });
    const ssClass = await createClass(prisma, { name: 'SS1', level: 'SSS', sortOrder: 31 });
    const subject = await createSubject(prisma, 'Chemistry');
    const department = await createDepartment(prisma, 'Science');
    await addClassSubjects(prisma, ssClass.id, session.id, [subject.id]);
    const enrollment = await enroll(prisma, {
      studentId: victimStudent.studentId,
      sessionId: session.id,
      classId: ssClass.id,
      departmentId: department.id,
    });
    const assignment = await prisma.teachingAssignment.create({
      data: {
        teacherId: victimTeacher.teacherId,
        classId: ssClass.id,
        subjectId: subject.id,
        sessionId: session.id,
      },
    });
    const importBatch = await prisma.importBatch.create({
      data: {
        type: 'STUDENTS',
        fileName: 'matrix.xlsx',
        sheetName: 'Students',
        rows: { headers: [], fields: [], rows: [] },
        summary: { total: 0, valid: 0, invalid: 0, duplicates: 0, updates: 0, creates: 0 },
        createdById: admin.id,
        expiresAt: new Date(Date.now() + 24 * 3600 * 1000),
      },
    });
    ids = {
      ownStudent: student.studentId,
      victimStudent: victimStudent.studentId,
      victimTeacher: victimTeacher.teacherId,
      victimAdmin: victimAdmin.id,
      session: session.id,
      term: session.termIds[0],
      ssClass: ssClass.id,
      subject: subject.id,
      department: department.id,
      enrollment,
      assignment: assignment.id,
      importBatch: importBatch.id,
      missing: MISSING_ID,
    };
    const adminCookie = await loginAs('admin');
    await api(app, adminCookie)
      .put(`/students/${ids.ownStudent}/photo`)
      .attach('photo', photo, { filename: 'p.png', contentType: 'image/png' })
      .expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  /** A fresh session for each check, from a random IP so the login IP limit never trips. */
  async function loginAs(actor: Actor): Promise<string | undefined> {
    const user = credentials.get(actor);
    if (!user) return undefined;
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set(CSRF)
      .set('X-Forwarded-For', `10.${randomInt(255)}.${randomInt(255)}.${randomInt(255)}`)
      .send(user)
      .expect(200);
    return sessionCookieFrom(res);
  }

  /**
   * BE-9.4: the matrix is compared with the API's own route list, so a new route without a row
   * (or a row whose route was removed) fails here. Public routes are tested in their own suites.
   */
  it('has a row for every protected route, and no row without a route', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, DiscoveryModule],
    }).compile();
    const { routes, publicRoutes } = scanRoutes(moduleRef);
    await moduleRef.close();

    const protectedRoutes = routes.filter((route) => !publicRoutes.includes(route));
    const pattern = (route: string) => {
      const [method = '', path = ''] = route.split(' ');
      const regex = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:\w+/g, '[^/]+');
      return { method: method.toLowerCase(), regex: new RegExp(`^${regex}$`) };
    };
    const rowRoutes = ROWS.map((row) => ({
      method: row.method,
      path: row.path(placeholderIds).split('?')[0] ?? '',
    }));
    const covers = (route: string) => {
      const { method, regex } = pattern(route);
      return rowRoutes.some((row) => row.method === method && regex.test(row.path));
    };

    expect(protectedRoutes.filter((route) => !covers(route))).toEqual([]);
    const orphanRows = rowRoutes.filter(
      (row) =>
        !protectedRoutes.some((route) => {
          const { method, regex } = pattern(route);
          return method === row.method && regex.test(row.path);
        }),
    );
    expect(orphanRows).toEqual([]);
  });

  const cases = ROWS.flatMap((row) =>
    ACTORS.map((actor) => {
      const expected: Expect =
        actor === 'anonymous' ? 401 : (row.expect[actor] ?? row.expect.default);
      return {
        row,
        actor,
        expected,
        name: `${row.method.toUpperCase()} ${row.path(placeholderIds)} as ${actor} → ${expected}`,
      };
    }),
  );

  it.each(cases)('$name', async ({ row, actor, expected }) => {
    const cookie = await loginAs(actor);
    let req = api(app, cookie)[row.method](row.path(ids));
    if (row.upload)
      req = req.attach('photo', photo, { filename: 'p.png', contentType: 'image/png' });
    else if (row.body) req = req.send(row.body);
    const res = await req;

    if (expected === 'ok') {
      expect([401, 403, 404]).not.toContain(res.status);
    } else {
      expect(res.status).toBe(expected);
    }
  });

  it('every BE-1 to BE-9 route is in the matrix', () => {
    // Keep in step with app.routes.spec.ts: a new route must be added above.
    // BE-5: 2 report card PDFs, 3 job routes, 3 broadsheet routes.
    // BE-6: 5 SMS log routes (retry-failed twice: announcements and results texts differ),
    // resend, publish SMS preview, 4 announcement routes.
    // BE-7: 4 promotion routes, 2 rollover routes, copy assignments.
    // BE-5.4: 2 conduct routes, 7 signature routes.
    // BE-8: 8 news routes, 2 enquiry routes.
    // BE-9: full data export.
    // ADR-0024: permanent student delete.
    // ADR-0025: class and department delete.
    expect(ROWS).toHaveLength(
      31 + 40 + 10 + 5 + 2 + 4 + 3 + 5 + 2 + 2 + 3 + 3 + 12 + 7 + 9 + 10 + 1 + 1 + 2,
    );
  });
});
