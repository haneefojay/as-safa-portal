import { Role } from './roles.js';

/**
 * Permission matrix (ADR-0007). Roles are checked by `@Roles(...)` on each route; scope
 * (which class, subject or student) is checked by the API's PolicyService. "Scoped" entries
 * for teachers are granted here and narrowed there. Q11 defaults: teachers cannot view the
 * broadsheet or send announcements.
 */
export const Permission = {
  RESULTS_VIEW_OWN: 'results.view.own',
  SCORES_EDIT: 'scores.edit',
  COMMENTS_EDIT: 'comments.edit',
  PRINCIPAL_COMMENT_EDIT: 'principalComment.edit',
  REPORT_CARDS_REVIEW: 'reportCards.review',
  BROADSHEET_VIEW: 'broadsheet.view',
  RESULTS_PUBLISH: 'results.publish',
  RESULTS_UNPUBLISH: 'results.unpublish',
  STUDENTS_MANAGE: 'students.manage',
  TEACHERS_MANAGE: 'teachers.manage',
  IMPORTS_MANAGE: 'imports.manage',
  ACADEMICS_MANAGE: 'academics.manage',
  PROMOTION_MANAGE: 'promotion.manage',
  ANNOUNCEMENTS_SEND: 'announcements.send',
  NEWS_MANAGE: 'news.manage',
  ENQUIRIES_VIEW: 'enquiries.view',
  ADMINS_MANAGE: 'admins.manage',
  AUDIT_VIEW: 'audit.view',
  EXPORTS_RUN: 'exports.run',
} as const;

export type Permission = (typeof Permission)[keyof typeof Permission];

const ADMIN_PERMISSIONS: readonly Permission[] = [
  Permission.PRINCIPAL_COMMENT_EDIT,
  Permission.REPORT_CARDS_REVIEW,
  Permission.BROADSHEET_VIEW,
  Permission.RESULTS_PUBLISH,
  Permission.RESULTS_UNPUBLISH,
  Permission.STUDENTS_MANAGE,
  Permission.TEACHERS_MANAGE,
  Permission.IMPORTS_MANAGE,
  Permission.ACADEMICS_MANAGE,
  Permission.PROMOTION_MANAGE,
  Permission.ANNOUNCEMENTS_SEND,
  Permission.NEWS_MANAGE,
  Permission.ENQUIRIES_VIEW,
  Permission.AUDIT_VIEW,
  Permission.EXPORTS_RUN,
];

export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  [Role.STUDENT]: [Permission.RESULTS_VIEW_OWN],
  [Role.TEACHER]: [Permission.SCORES_EDIT, Permission.COMMENTS_EDIT],
  [Role.ADMIN]: ADMIN_PERMISSIONS,
  // Super Admin has every Admin permission (brief §4) plus Admin management.
  [Role.SUPER_ADMIN]: [...ADMIN_PERMISSIONS, Permission.ADMINS_MANAGE],
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
