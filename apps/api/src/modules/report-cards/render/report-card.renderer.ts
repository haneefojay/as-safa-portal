import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import { type ComponentScore, SCORE_LIMITS } from '@asafa/shared';
import { type ReportCardViewModel } from './report-card.view-model';

// ---------------------------------------------------------------------------------------------
// Layout constants (ADR-0011: keep them here so the layout can follow the school's template, Q7).
// Units are PDF points (1/72 inch). A4 = 595.28 x 841.89.
// ---------------------------------------------------------------------------------------------
const FONT_DIR = join(__dirname, '..', '..', '..', '..', 'assets', 'fonts');
const FONTS = {
  display: join(FONT_DIR, 'Fraunces-SemiBold.ttf'),
  displayBold: join(FONT_DIR, 'Fraunces-Bold.ttf'),
  body: join(FONT_DIR, 'PlusJakartaSans-Regular.ttf'),
  medium: join(FONT_DIR, 'PlusJakartaSans-Medium.ttf'),
  semibold: join(FONT_DIR, 'PlusJakartaSans-SemiBold.ttf'),
  bold: join(FONT_DIR, 'PlusJakartaSans-Bold.ttf'),
} as const;

const PAGE = { size: 'A4', margin: 42 } as const;
const PAGE_WIDTH = 595.28;
const CONTENT_WIDTH = PAGE_WIDTH - PAGE.margin * 2;

// Design tokens (docs/design/design-system.md). Print: navy lines only, no ink-heavy fills.
const COLOR = {
  navy: '#0B1F3A',
  navyLine: '#1C4078',
  gold: '#C9A227',
  ink: '#1A1A17',
  inkMuted: '#57564F',
} as const;

const CREST = { size: 58 };
const TABLE = {
  headerHeight: 26,
  rowHeight: 20,
  cellPaddingX: 6,
  fontSize: 9,
  // Subject | Test 1 | Test 2 | Exam | Total | Grade | Remark (widths sum to CONTENT_WIDTH)
  columns: [
    { key: 'subject', label: 'Subject', width: 170, align: 'left' },
    { key: 'test1', label: `Test 1 (${SCORE_LIMITS.test1})`, width: 52, align: 'right' },
    { key: 'test2', label: `Test 2 (${SCORE_LIMITS.test2})`, width: 52, align: 'right' },
    { key: 'exam', label: `Exam (${SCORE_LIMITS.exam})`, width: 52, align: 'right' },
    { key: 'total', label: 'Total (100)', width: 56, align: 'right' },
    { key: 'grade', label: 'Grade', width: 42, align: 'center' },
    { key: 'remark', label: 'Remark', width: CONTENT_WIDTH - 424, align: 'left' },
  ],
} as const;
const TNUM = ['tnum'] as PDFKit.Mixins.OpenTypeFeatures[];

type Doc = PDFKit.PDFDocument;

function formatScore(value: ComponentScore): string {
  if (value === null) return '–';
  return String(value);
}

/** Placeholder crest until the school sends its logo (Q16). Logo comes from settings storage in BE-5. */
function drawCrest(doc: Doc, x: number, y: number): void {
  const s = CREST.size;
  doc
    .save()
    .moveTo(x, y)
    .lineTo(x + s, y)
    .lineTo(x + s, y + s * 0.55)
    .bezierCurveTo(x + s, y + s * 0.85, x + s * 0.6, y + s, x + s / 2, y + s * 1.05)
    .bezierCurveTo(x + s * 0.4, y + s, x, y + s * 0.85, x, y + s * 0.55)
    .closePath()
    .lineWidth(2)
    .strokeColor(COLOR.gold)
    .stroke()
    .restore();
  doc
    .font(FONTS.displayBold)
    .fontSize(20)
    .fillColor(COLOR.navy)
    .text('AS', x, y + s * 0.3, { width: s, align: 'center', lineBreak: false });
}

function drawHeader(doc: Doc, vm: ReportCardViewModel): number {
  const top = PAGE.margin;
  drawCrest(doc, PAGE.margin, top);
  const textX = PAGE.margin + CREST.size + 16;
  const textWidth = CONTENT_WIDTH - CREST.size - 16;

  doc.font(FONTS.display).fontSize(22).fillColor(COLOR.navy);
  doc.text(vm.school.name, textX, top + 2, { width: textWidth });
  doc.font(FONTS.body).fontSize(9.5).fillColor(COLOR.inkMuted);
  if (vm.school.motto) doc.text(vm.school.motto, textX, doc.y + 2, { width: textWidth });
  doc.text(vm.school.address, textX, doc.y + 1, { width: textWidth });

  let y = Math.max(doc.y, top + CREST.size * 1.05) + 14;
  doc
    .moveTo(PAGE.margin, y)
    .lineTo(PAGE.margin + CONTENT_WIDTH, y)
    .lineWidth(1.2)
    .strokeColor(COLOR.navy)
    .stroke();
  y += 12;

  doc.font(FONTS.displayBold).fontSize(15).fillColor(COLOR.navy);
  doc.text(`Report Card: ${vm.termLabel}, ${vm.session}`, PAGE.margin, y, { width: CONTENT_WIDTH });
  return doc.y + 10;
}

function drawStudentBlock(doc: Doc, vm: ReportCardViewModel, top: number): number {
  const fields: [string, string][] = [
    ['Name', `${vm.student.surname.toUpperCase()} ${vm.student.otherNames}`],
    ['Admission Number', vm.student.admissionNumber],
    ['Class', vm.student.className],
    ['Session', vm.session],
    ['Term', vm.termLabel],
  ];
  const columnWidth = CONTENT_WIDTH / 3;
  fields.forEach(([label, value], index) => {
    // Name spans two columns on the first row.
    const col = index === 0 ? 0 : (index + 1) % 3;
    const row = index === 0 ? 0 : Math.floor((index + 1) / 3);
    const x = PAGE.margin + col * columnWidth;
    const y = top + row * 32;
    const width = index === 0 ? columnWidth * 2 - 8 : columnWidth - 8;
    doc.font(FONTS.body).fontSize(7.5).fillColor(COLOR.inkMuted).text(label, x, y, { width });
    doc
      .font(FONTS.semibold)
      .fontSize(10.5)
      .fillColor(COLOR.ink)
      .text(value, x, y + 10, { width, lineBreak: false });
  });
  return top + 2 * 32 + 8;
}

function drawTable(doc: Doc, vm: ReportCardViewModel, top: number): number {
  const left = PAGE.margin;
  const right = left + CONTENT_WIDTH;

  // Header row
  let x = left;
  doc.font(FONTS.semibold).fontSize(8).fillColor(COLOR.navy);
  for (const column of TABLE.columns) {
    doc.text(column.label, x + TABLE.cellPaddingX, top + 8, {
      width: column.width - TABLE.cellPaddingX * 2,
      align: column.align,
      lineBreak: false,
    });
    x += column.width;
  }
  let y = top + TABLE.headerHeight;
  doc.moveTo(left, top).lineTo(right, top).lineWidth(1).strokeColor(COLOR.navy).stroke();
  doc.moveTo(left, y).lineTo(right, y).lineWidth(1).strokeColor(COLOR.navy).stroke();

  // Body rows
  for (const row of vm.rows) {
    const cells: Record<(typeof TABLE.columns)[number]['key'], string> = {
      subject: row.subject,
      test1: formatScore(row.test1),
      test2: formatScore(row.test2),
      exam: formatScore(row.exam),
      total: String(row.total),
      grade: row.grade,
      remark: row.remark,
    };
    x = left;
    for (const column of TABLE.columns) {
      const isTotal = column.key === 'total' || column.key === 'grade';
      doc
        .font(isTotal ? FONTS.semibold : FONTS.body)
        .fontSize(TABLE.fontSize)
        .fillColor(COLOR.ink)
        .text(cells[column.key], x + TABLE.cellPaddingX, y + 6, {
          width: column.width - TABLE.cellPaddingX * 2,
          align: column.align,
          lineBreak: false,
          ellipsis: true,
          features: column.align === 'right' ? TNUM : [],
        });
      x += column.width;
    }
    y += TABLE.rowHeight;
    doc
      .moveTo(left, y)
      .lineTo(right, y)
      .lineWidth(0.4)
      .strokeColor(COLOR.navyLine)
      .strokeOpacity(0.35)
      .stroke();
    doc.strokeOpacity(1);
  }
  doc.moveTo(left, y).lineTo(right, y).lineWidth(1).strokeColor(COLOR.navy).stroke();
  return y + 14;
}

function drawSummary(doc: Doc, vm: ReportCardViewModel, top: number): number {
  const { summary } = vm;
  const items: [string, string][] = [
    ['Total', `${summary.totalObtained} / ${summary.totalPossible}`],
    ['Average', summary.average.toFixed(1)],
    ['Subjects offered', String(vm.rows.length)],
  ];
  if (summary.position) {
    items.push(['Position in class', `${summary.position.position} of ${summary.position.outOf}`]);
  }
  const width = CONTENT_WIDTH / items.length;
  items.forEach(([label, value], index) => {
    const x = PAGE.margin + index * width;
    doc.font(FONTS.body).fontSize(7.5).fillColor(COLOR.inkMuted).text(label, x, top, { width });
    doc
      .font(FONTS.bold)
      .fontSize(13)
      .fillColor(COLOR.navy)
      .text(value, x, top + 10, { width, features: TNUM });
  });
  let y = top + 36;

  const key = vm.gradeKey
    .map((band) => `${band.grade} ${band.min}–${band.max} ${band.remark}`)
    .join('    ');
  doc
    .font(FONTS.medium)
    .fontSize(7.5)
    .fillColor(COLOR.inkMuted)
    .text(`Grade key:  ${key}`, PAGE.margin, y, {
      width: CONTENT_WIDTH,
    });
  y = doc.y + 14;
  return y;
}

function drawComment(doc: Doc, label: string, text: string, top: number): number {
  doc
    .font(FONTS.semibold)
    .fontSize(8.5)
    .fillColor(COLOR.navy)
    .text(label, PAGE.margin, top, { width: CONTENT_WIDTH });
  doc
    .font(FONTS.body)
    .fontSize(9.5)
    .fillColor(COLOR.ink)
    .text(text, PAGE.margin, doc.y + 3, {
      width: CONTENT_WIDTH,
      lineGap: 2,
    });
  const bottom = doc.y + 8;
  doc
    .moveTo(PAGE.margin, bottom)
    .lineTo(PAGE.margin + CONTENT_WIDTH, bottom)
    .lineWidth(0.4)
    .strokeColor(COLOR.navyLine)
    .strokeOpacity(0.35)
    .stroke();
  doc.strokeOpacity(1);
  return bottom + 12;
}

function drawComments(doc: Doc, vm: ReportCardViewModel, top: number): number {
  let y = drawComment(
    doc,
    "Class teacher's comment",
    vm.comments.classTeacher ?? 'No comment.',
    top,
  );
  if (vm.comments.principal !== undefined) {
    y = drawComment(doc, "Principal's comment", vm.comments.principal ?? 'No comment.', y);
  }
  if (vm.nextTermBegins) {
    doc
      .font(FONTS.semibold)
      .fontSize(9.5)
      .fillColor(COLOR.ink)
      .text(`Next term begins: ${vm.nextTermBegins}`, PAGE.margin, y, {
        width: CONTENT_WIDTH,
      });
    y = doc.y + 8;
  }
  return y;
}

function drawFooter(doc: Doc, vm: ReportCardViewModel): void {
  const y = 841.89 - PAGE.margin - 10;
  doc
    .font(FONTS.body)
    .fontSize(7)
    .fillColor(COLOR.inkMuted)
    .text(
      `Generated on ${vm.generatedOn}. ${vm.school.name}, ${vm.school.address}.`,
      PAGE.margin,
      y,
      { width: CONTENT_WIDTH, align: 'center', lineBreak: false },
    );
}

/** Renders one A4 portrait report card. Pure: view model in, PDF bytes out. */
export function renderReportCard(vm: ReportCardViewModel): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: PAGE.size,
      margin: PAGE.margin,
      info: {
        Title: `Report Card: ${vm.student.surname.toUpperCase()} ${vm.student.otherNames}, ${vm.termLabel} ${vm.session}`,
        Author: vm.school.name,
      },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    try {
      let y = drawHeader(doc, vm);
      y = drawStudentBlock(doc, vm, y);
      y = drawTable(doc, vm, y);
      y = drawSummary(doc, vm, y);
      drawComments(doc, vm, y);
      drawFooter(doc, vm);
      doc.end();
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}
