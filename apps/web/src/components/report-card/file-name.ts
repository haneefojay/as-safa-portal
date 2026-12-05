/** `Bello_Aisha_First_Term_2026-2027.pdf`, like the API's own name, for when it sends none. */
export function reportCardFileName(card: {
  student: { surname: string; otherNames: string };
  term: { name: string; sessionName: string };
}): string {
  const first = card.student.otherNames.split(/\s+/)[0] ?? '';
  return `${[card.student.surname, first, card.term.name, card.term.sessionName.replace('/', '-')]
    .join('_')
    .replace(/[^A-Za-z0-9_-]+/g, '_')}.pdf`;
}
