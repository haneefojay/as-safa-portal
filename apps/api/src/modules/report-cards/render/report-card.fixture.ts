import { computeTotal } from '@asafa/shared';
import { type ReportCardRow, type ReportCardViewModel } from './report-card.view-model';

/** Fictional student for the BE-0.5 spike and renderer tests. Not real data. */
const scores: [string, ReportCardRow['test1'], ReportCardRow['test2'], ReportCardRow['exam']][] = [
  ['English Language', 16, 17, 48],
  ['Mathematics', 18, 19, 55],
  ['Basic Science', 14, 15, 41],
  ['Basic Technology', 12, 13, 38],
  ['Social Studies', 17, 16, 50],
  ['Civic Education', 15, 'ABS', 44],
  ['Christian Religious Studies', 13, 14, 39],
  ['Yoruba', 11, 12, 30],
  ['Computer Studies', 19, 18, 57],
  ['Agricultural Science', 16, 15, 46],
  ['Cultural and Creative Arts', 14, 16, 43],
  ['Physical and Health Education', 18, 17, 51],
];

const GRADE_KEY = [
  { grade: 'A', min: 70, max: 100, remark: 'Excellent' },
  { grade: 'B', min: 60, max: 69, remark: 'Very Good' },
  { grade: 'C', min: 50, max: 59, remark: 'Good' },
  { grade: 'D', min: 45, max: 49, remark: 'Fair' },
  { grade: 'E', min: 40, max: 44, remark: 'Pass' },
  { grade: 'F', min: 0, max: 39, remark: 'Fail' },
];

function gradeFor(total: number) {
  const band = GRADE_KEY.find((b) => total >= b.min && total <= b.max);
  if (!band) throw new Error(`No grade for ${total}`);
  return band;
}

const rows: ReportCardRow[] = scores.map(([subject, test1, test2, exam]) => {
  const total = computeTotal({ test1, test2, exam });
  const band = gradeFor(total);
  return { subject, test1, test2, exam, total, grade: band.grade, remark: band.remark };
});

const totalObtained = rows.reduce((sum, row) => sum + row.total, 0);

export const reportCardFixture: ReportCardViewModel = {
  school: {
    name: 'As-Safa Academy',
    motto: 'Knowledge and Character', // TODO(content): the school's real motto
    address: 'Agbara-Igbesa, Ogun State', // TODO(content): full postal address
  },
  termLabel: 'First Term',
  session: '2026/2027',
  student: {
    surname: 'Bello',
    otherNames: 'Aisha Oluwaseun',
    admissionNumber: 'ASA/2023/0142',
    className: 'JSS2 A',
  },
  rows,
  summary: {
    totalObtained,
    totalPossible: rows.length * 100,
    average: Math.round((totalObtained / rows.length) * 10) / 10,
    position: { position: 4, outOf: 31 },
  },
  gradeKey: GRADE_KEY,
  comments: {
    classTeacher:
      'Aisha is attentive and works well with others. She should keep practising her Yoruba reading at home, and her Mathematics this term was excellent.',
    principal: 'A good result. Keep it up.',
  },
  nextTermBegins: '5 Jan 2027',
  generatedOn: '3 Dec 2026',
};
