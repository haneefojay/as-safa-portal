import type { ClassLevel } from '@asafa/shared';

/**
 * Website copy (FE-8). The one file to edit when the school sends its text.
 *
 * - Facts marked "flyer" come from the school's admissions flyer (Haneef, 13 Dec 2026).
 * - Everything marked TODO(content) is a placeholder for the school to write or approve (Q16).
 * - The school's name, motto, tagline, address and main phone come from Settings in the portal
 *   (`GET /public/school`), so the school changes them there without a developer. The values here
 *   are only used until Settings has them.
 */

export type NavLink = { href: string; label: string };

export const SITE_NAV: NavLink[] = [
  { href: '/about', label: 'About' },
  { href: '/academics', label: 'Academics' },
  { href: '/admissions', label: 'Admissions' },
  { href: '/news', label: 'News' },
  { href: '/contact', label: 'Contact' },
];

/** Used until Settings has a motto or address (flyer). */
export const FALLBACK_MOTTO = 'A Journey to Excellence';
export const FALLBACK_ADDRESS =
  'As-Safa Academic Street, before DTA Road, opposite JJQ Junction, Agbara-Igbesa, Ogun State';

/** Flyer. */
export const TAGLINE = 'From Nursery to S.S.S.';
export const PROMISE = ['Nurture', 'Educate', 'Inspire'] as const;
export const VERSE = { text: 'My Lord, increase me in knowledge.', reference: 'Qur’an 20:114' };

/** Flyer. Phones are E.164; the site shows them as 0807 654 1750. */
export const CONTACT = {
  phones: ['+2348076541750', '+2348058836405'] as [string, ...string[]],
  whatsapp: '+2348058836405',
  email: 'academy.asfa@gmail.com',
  /** TODO(content): office hours from the school. Not shown while null (no invented facts). */
  officeHours: null as string | null,
};

/**
 * Google Maps search for the address (no embed, no API key: a heavy embed would cost visitors on
 * slow data). TODO(content): replace with the school's exact map pin link.
 */
export function mapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

/** Flyer: the four values. TODO(content): the lines under each are ours, for the school to approve. */
export const VALUES = [
  {
    name: 'Knowledge',
    line: 'Lessons that build real understanding, in modern and Islamic studies.',
  },
  { name: 'Faith', line: 'The Qur’an and the Sunnah at the heart of daily school life.' },
  { name: 'Character', line: 'Discipline, good manners and respect, taught and expected.' },
  { name: 'Excellence', line: 'High standards in class, in sport and in conduct.' },
];

/**
 * Flyer: Early Years Foundation Stage, Primary and Secondary, day and boarding.
 * TODO(content): the descriptions are placeholders for the school to write.
 */
export const SECTIONS: { level: ClassLevel; name: string; stage: string; line: string }[] = [
  {
    level: 'EARLY_YEARS',
    name: 'Early Years',
    stage: 'Nursery',
    line: 'The Early Years Foundation Stage: play, early reading and numbers, and first lessons in the Qur’an.',
  },
  {
    level: 'PRIMARY',
    name: 'Primary',
    stage: 'Primary 1 to 6',
    line: 'Strong foundations in English, Mathematics and Science, with Arabic and Islamic Studies.',
  },
  {
    level: 'JSS',
    name: 'Junior Secondary',
    stage: 'JSS 1 to 3',
    line: 'A broad curriculum leading to the Basic Education Certificate Examination.',
  },
  {
    level: 'SSS',
    name: 'Senior Secondary',
    stage: 'SS 1 to 3',
    line: 'Senior secondary subjects leading to the school certificate examinations.',
  },
];

/** Flyer: what the school offers. TODO(content): the lines are placeholders. */
export const PROGRAMMES = [
  {
    name: 'Islamic and modern education',
    line: 'The national curriculum taught alongside Arabic and Islamic Studies.',
  },
  {
    name: 'Qur’an memorisation',
    line: 'Guided memorisation (Hifz) at every level, at each child’s pace.',
  },
  {
    name: 'Discipline and character building',
    line: 'Clear expectations, close care and good examples from staff.',
  },
  {
    name: 'Sports and extra-curricular activities',
    line: 'Games, clubs and competitions that build confidence and teamwork.',
  },
];

/** Flyer. */
export const BOARDING = {
  title: 'Day and boarding',
  // TODO(content): who can board (ages, classes) and what boarding includes.
  line: 'Students can attend as day students or board at the school.',
};

/**
 * TODO(content): the school's story, mission and leadership. Built only from the flyer for now;
 * nothing is invented. Leadership is not shown while the list is empty.
 */
export const ABOUT = {
  intro:
    'As-Safa Academy is an Islamic and modern school in Agbara-Igbesa, Ogun State, teaching children from Nursery to Senior Secondary.',
  story: [
    'Every pupil follows the national curriculum alongside Arabic, Islamic Studies and the memorisation of the Qur’an, so that knowledge and faith grow together.',
    'The school takes day students and boarders, and cares as much about discipline and character as about results.',
  ],
  mission: 'To nurture, educate and inspire every child on a journey to excellence.',
  leadership: [] as { role: string; name: string }[],
};

/** Information only: there are no online applications (brief §9). TODO(content): the school's steps. */
export const ADMISSION_STEPS = [
  {
    title: 'Ask about a place',
    line: 'Send the enquiry form below, call or send a WhatsApp message. The school will reply.',
  },
  {
    title: 'Visit the school',
    line: 'See the classrooms, meet the staff and collect the admission form.',
  },
  {
    title: 'Entrance assessment',
    line: 'Your child sits a short assessment for their class. The school tells you the date.',
  },
  {
    title: 'Admission',
    line: 'Return the completed form and documents. The school confirms your child’s place and class.',
  },
];

/** TODO(content): the school's list. */
export const ADMISSION_DOCUMENTS = [
  'Birth certificate or declaration of age',
  'Two recent passport photographs',
  'Last school report (Primary and Secondary)',
  'Transfer letter, if moving from another school',
];

export const ENQUIRY_INTRO =
  'Tell us about your child and the school will call you back. We use your details only to reply to you.';
