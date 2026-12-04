import { Role } from '@asafa/shared';
import {
  BookOpen,
  CalendarRange,
  ClipboardList,
  FileSpreadsheet,
  GraduationCap,
  House,
  type LucideIcon,
  Megaphone,
  MessageSquareText,
  Newspaper,
  Inbox,
  ScrollText,
  Settings,
  ShieldCheck,
  User,
  UserCog,
  Users,
  Library,
  ArrowUpRight,
} from 'lucide-react';

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Only these roles see the item (defaults to every role of the section). */
  roles?: Role[];
  /** Active only on an exact match (role homes). */
  exact?: boolean;
};

export type NavGroup = { label: string | null; items: NavItem[] };

/**
 * Portal navigation per role (routes from docs/roadmap/frontend). Pages that are not built yet
 * show their FE phase's placeholder until that phase lands.
 */
const ADMIN_NAV: NavGroup[] = [
  { label: null, items: [{ label: 'Home', href: '/admin', icon: House, exact: true }] },
  {
    label: 'People',
    items: [
      { label: 'Students', href: '/admin/students', icon: GraduationCap },
      { label: 'Teachers', href: '/admin/teachers', icon: Users },
      { label: 'Admins', href: '/admin/admins', icon: ShieldCheck, roles: [Role.SUPER_ADMIN] },
      { label: 'Imports', href: '/admin/imports', icon: FileSpreadsheet },
    ],
  },
  {
    label: 'Academics',
    items: [
      { label: 'Sessions and terms', href: '/admin/academics/sessions', icon: CalendarRange },
      { label: 'Classes', href: '/admin/academics/classes', icon: Library },
      { label: 'Subjects', href: '/admin/academics/subjects', icon: BookOpen },
      { label: 'Assignments', href: '/admin/academics/assignments', icon: UserCog },
    ],
  },
  {
    label: 'Results',
    items: [
      { label: 'Results', href: '/admin/results', icon: ClipboardList },
      { label: 'Promotion', href: '/admin/promotion', icon: ArrowUpRight },
    ],
  },
  {
    label: 'Messages',
    items: [
      { label: 'SMS log', href: '/admin/sms', icon: MessageSquareText },
      { label: 'Announcements', href: '/admin/announcements', icon: Megaphone },
    ],
  },
  {
    label: 'Website',
    items: [
      { label: 'News', href: '/admin/news', icon: Newspaper },
      { label: 'Enquiries', href: '/admin/enquiries', icon: Inbox },
    ],
  },
  {
    label: 'School',
    items: [
      { label: 'Settings', href: '/admin/settings', icon: Settings },
      { label: 'Audit log', href: '/admin/audit', icon: ScrollText },
    ],
  },
];

/** Teachers and students mostly use phones: a short list that also fits a bottom tab bar (≤ 4). */
const TEACHER_NAV: NavGroup[] = [
  {
    label: null,
    items: [
      { label: 'Home', href: '/teacher', icon: House, exact: true },
      { label: 'Profile', href: '/teacher/profile', icon: User },
    ],
  },
];

const STUDENT_NAV: NavGroup[] = [
  {
    label: null,
    items: [
      { label: 'Home', href: '/student', icon: House, exact: true },
      { label: 'Results', href: '/student/results', icon: ClipboardList },
      { label: 'Profile', href: '/student/profile', icon: User },
    ],
  },
];

export function navigationFor(role: Role): NavGroup[] {
  const groups =
    role === Role.TEACHER ? TEACHER_NAV : role === Role.STUDENT ? STUDENT_NAV : ADMIN_NAV;
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.roles || item.roles.includes(role)),
    }))
    .filter((group) => group.items.length > 0);
}

/** Roles that get the bottom tab bar on phones. */
export function usesTabBar(role: Role): boolean {
  return role === Role.TEACHER || role === Role.STUDENT;
}

export function roleHome(role: Role): string {
  if (role === Role.TEACHER) return '/teacher';
  if (role === Role.STUDENT) return '/student';
  return '/admin';
}

export const ROLE_LABEL: Record<Role, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  TEACHER: 'Teacher',
  STUDENT: 'Student',
};

export function isActive(item: NavItem, pathname: string): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** Public website links (FE-8 builds the pages). */
export const SITE_NAV = [
  { label: 'About', href: '/about' },
  { label: 'Academics', href: '/academics' },
  { label: 'Admissions', href: '/admissions' },
  { label: 'News', href: '/news' },
  { label: 'Contact', href: '/contact' },
] as const;
