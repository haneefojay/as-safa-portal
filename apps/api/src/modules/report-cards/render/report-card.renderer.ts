import {
  type ComponentScore,
  formatDisplayDate,
  MAX_TOTAL,
  ordinal,
  type ReportCard,
  SCORE_LIMITS,
  todayInLagos,
} from '@asafa/shared';
import { A4, PDF_COLOR, PDF_FONTS, renderPdf } from '../../../infra/pdf/pdf.util';

// ---------------------------------------------------------------------------------------------
// Layout constants (ADR-0011: keep them here so the layout can follow the school's template, Q7).
// Units are PDF points (1/72 inch). A4 portrait = 595.28 x 841.89.
// ---------------------------------------------------------------------------------------------
const FONTS = PDF_FONTS;
const COLOR = PDF_COLOR;

const MARGIN = 42;
const CONTENT_WIDTH = A4.width - MARGIN * 2;
const FOOTER_HEIGHT = 18;
/** Lowest y content may reach; the footer sits below it. */
const CONTENT_BOTTOM = A4.height - MARGIN - FOOTER_HEIGHT;

const CREST = { size: 58 };
const STUDENT_BLOCK = { rowHeight: 32, nameMinFont: 8, nameFont: 10.5 };

/**
 * Subject rows. Up to `roomyRows` subjects use the roomy size; from there to `maxRowsPerPage`
 * the size shrinks linearly to the compact size (9 pt minimum). More subjects than
 * `maxRowsPerPage` continue on the next page with the headers repeated.
 */
const TABLE = {
  headerHeight: 26,
  cellPaddingX: 6,
  roomyRows: 12,
  maxRowsPerPage: 20,
  roomy: { rowHeight: 21, fontSize: 10 },
  compact: { rowHeight: 16, fontSize: 9 },
  widths: {
    subject: 150,
    score: 48,
    total: 50,
    classAverage: 46,
    grade: 40,
  },
} as const;

/** Long subject names and remarks shrink to this before being cut. */
const CELL_MIN_FONT = 8;

const WATERMARK = { text: 'DRAFT, NOT PUBLISHED', fontSize: 54, angle: -40, opacity: 0.55 };

const TNUM = ['tnum'] as PDFKit.Mixins.OpenTypeFeatures[];

// ---------------------------------------------------------------------------------------------

type Doc = PDFKit.PDFDocument;

export interface ReportCardRenderOptions {
  /** The school's logo (PNG from settings), or null for the placeholder crest (Q16). */
  logo: Buffer | null;
  /** True for anything not served from a published snapshot. */
  watermark: boolean;
}

type ColumnKey =
  'subject' | 'test1' | 'test2' | 'exam' | 'total' | 'classAverage' | 'grade' | 'remark';

interface Column {
  key: ColumnKey;
  label: string;
  width: number;
  align: 'left' | 'right' | 'center';
}

/** "–" not entered, "ABS" absent, else the number. */
export function formatComponent(value: ComponentScore): string {
  if (value === null) return '–';
  return String(value);
}

/** Columns follow the school's show settings: no class average or grade columns when hidden. */
function columnsFor(card: ReportCard): Column[] {
  const w = TABLE.widths;
  const columns: Column[] = [
    { key: 'subject', label: 'Subject', width: w.subject, align: 'left' },
    { key: 'test1', label: `Test 1 (${SCORE_LIMITS.test1})`, width: w.score, align: 'right' },
    { key: 'test2', label: `Test 2 (${SCORE_LIMITS.test2})`, width: w.score, align: 'right' },
    { key: 'exam', label: `Exam (${SCORE_LIMITS.exam})`, width: w.score, align: 'right' },
    { key: 'total', label: `Total (${MAX_TOTAL})`, width: w.total, align: 'right' },
  ];
  if (card.show.classAverage) {
    columns.push({
      key: 'classAverage',
      label: 'Class avg',
      width: w.classAverage,
      align: 'right',
    });
  }
  if (card.show.grade) {
    columns.push({ key: 'grade', label: 'Grade', width: w.grade, align: 'center' });
  }
  const used = columns.reduce((sum, c) => sum + c.width, 0);
  if (card.show.grade) {
    columns.push({ key: 'remark', label: 'Remark', width: CONTENT_WIDTH - used, align: 'left' });
  } else {
    // Give the spare width to the subject name.
    columns[0] = { ...columns[0]!, width: w.subject + CONTENT_WIDTH - used };
  }
  return columns;
}

/** Row size for the number of subjects on the first page. */
export function rowMetrics(subjectCount: number): { rowHeight: number; fontSize: number } {
  const { roomy, compact, roomyRows, maxRowsPerPage } = TABLE;
  if (subjectCount <= roomyRows) return { ...roomy };
  if (subjectCount >= maxRowsPerPage) return { ...compact };
  const t = (subjectCount - roomyRows) / (maxRowsPerPage - roomyRows);
  return {
    rowHeight: roomy.rowHeight + (compact.rowHeight - roomy.rowHeight) * t,
    fontSize: roomy.fontSize + (compact.fontSize - roomy.fontSize) * t,
  };
}

function fullName(card: ReportCard): string {
  return `${card.student.surname.toUpperCase()} ${card.student.otherNames}`.trim();
}

function rule(doc: Doc, y: number, width: number, color: string = COLOR.brand): void {
  doc
    .moveTo(MARGIN, y)
    .lineTo(MARGIN + CONTENT_WIDTH, y)
    .lineWidth(width)
    .strokeColor(color)
    .stroke();
}

/** Placeholder crest until the school sends its logo (Q16). */
function drawPlaceholderCrest(doc: Doc, x: number, y: number): void {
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
    .strokeColor(COLOR.brand)
    .stroke()
    .restore();
  doc
    .font(FONTS.displayBold)
    .fontSize(20)
    .fillColor(COLOR.brandDark)
    .text('AS', x, y + s * 0.3, { width: s, align: 'center', lineBreak: false });
}

function drawCrest(doc: Doc, logo: Buffer | null, x: number, y: number): void {
  if (logo) {
    try {
      doc.image(logo, x, y, { fit: [CREST.size, CREST.size], align: 'center', valign: 'center' });
      return;
    } catch {
      // An unreadable logo must not stop a report card printing; fall back to the crest.
    }
  }
  drawPlaceholderCrest(doc, x, y);
}

/** Drawn under the content of every page: watermark (drafts) and footer. */
function decoratePage(doc: Doc, card: ReportCard, opts: ReportCardRenderOptions): void {
  if (opts.watermark) {
    doc.save();
    doc.rotate(WATERMARK.angle, { origin: [A4.width / 2, A4.height / 2] });
    doc
      .font(FONTS.bold)
      .fontSize(WATERMARK.fontSize)
      .fillColor(COLOR.watermark)
      .fillOpacity(WATERMARK.opacity)
      .text(WATERMARK.text, -A4.width / 2, A4.height / 2 - WATERMARK.fontSize / 2, {
        width: A4.width * 2,
        align: 'center',
        lineBreak: false,
      });
    doc.restore();
    doc.fillOpacity(1);
  }
  const generatedOn = formatDisplayDate(todayInLagos(new Date(card.generatedAt)));
  const margins = doc.page.margins;
  doc.page.margins = { ...margins, bottom: 0 }; // The footer sits inside the bottom margin.
  doc
    .font(FONTS.body)
    .fontSize(7)
    .fillColor(COLOR.inkMuted)
    .text(
      `${fullName(card)}, ${card.class.name}, ${card.term.name} ${card.term.sessionName}. ` +
        `${card.publication ? 'Published' : 'Generated'} on ${generatedOn}. ${card.school.name}.`,
      MARGIN,
      A4.height - MARGIN - 4,
      { width: CONTENT_WIDTH, align: 'center', lineBreak: false },
    );
  doc.page.margins = margins;
}

function drawHeader(doc: Doc, card: ReportCard, opts: ReportCardRenderOptions): number {
  const top = MARGIN;
  drawCrest(doc, opts.logo, MARGIN, top);
  const textX = MARGIN + CREST.size + 16;
  const textWidth = CONTENT_WIDTH - CREST.size - 16;

  doc.font(FONTS.displayBold).fontSize(20).fillColor(COLOR.brandDark);
  doc.text(card.school.name, textX, top + 2, { width: textWidth });
  doc.font(FONTS.body).fontSize(9.5).fillColor(COLOR.inkMuted);
  if (card.school.motto) doc.text(card.school.motto, textX, doc.y + 2, { width: textWidth });
  const contact = [card.school.address, card.school.phone].filter(Boolean).join('. ');
  doc.text(contact, textX, doc.y + 1, { width: textWidth });

  let y = Math.max(doc.y, top + CREST.size * 1.05) + 12;
  rule(doc, y, 1.2);
  y += 12;
  doc.font(FONTS.displayBold).fontSize(15).fillColor(COLOR.brandDark);
  doc.text(`Report Card: ${card.term.name}, ${card.term.sessionName}`, MARGIN, y, {
    width: CONTENT_WIDTH,
  });
  return doc.y + 10;
}

/** Continuation pages: a one-line header so a loose page still says whose card it is. */
function drawContinuationHeader(doc: Doc, card: ReportCard): number {
  doc
    .font(FONTS.semibold)
    .fontSize(10)
    .fillColor(COLOR.brandDark)
    .text(
      `${card.school.name}. Report Card: ${card.term.name}, ${card.term.sessionName} (continued)`,
      MARGIN,
      MARGIN,
      { width: CONTENT_WIDTH, lineBreak: false },
    );
  doc
    .font(FONTS.body)
    .fontSize(9)
    .fillColor(COLOR.inkMuted)
    .text(
      `${fullName(card)}, ${card.student.admissionNumber}, ${card.class.name}`,
      MARGIN,
      doc.y + 2,
      {
        width: CONTENT_WIDTH,
        lineBreak: false,
      },
    );
  const y = doc.y + 8;
  rule(doc, y, 1);
  return y + 12;
}

/**
 * Fits `value` on one line of `width`: shrinks the font down to `minSize`, then cuts it with
 * "…". Sets the font size on `doc` and returns the text to write (PDFKit would wrap instead).
 */
export function fitLine(
  doc: Doc,
  value: string,
  width: number,
  size: number,
  minSize: number,
): string {
  let fontSize = size;
  while (fontSize > minSize && doc.fontSize(fontSize).widthOfString(value) > width) {
    fontSize = Math.max(minSize, fontSize - 0.5);
  }
  doc.fontSize(fontSize);
  if (doc.widthOfString(value) <= width) return value;
  let cut = value;
  while (cut.length > 1 && doc.widthOfString(`${cut}…`) > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/** Writes `value` on one line, shrinking the font (to `minSize`) before truncating. */
function fitText(
  doc: Doc,
  value: string,
  x: number,
  y: number,
  width: number,
  font: string,
  size: number,
  minSize: number,
): void {
  doc.font(font);
  const text = fitLine(doc, value, width, size, minSize);
  doc.text(text, x, y, { width, lineBreak: false });
}

function drawStudentBlock(doc: Doc, card: ReportCard, top: number): number {
  const fields: [string, string][] = [
    ['Name', fullName(card)],
    ['Admission Number', card.student.admissionNumber],
    ['Class', card.class.name],
    ['Session', card.term.sessionName],
    ['Term', card.term.name],
  ];
  const columnWidth = CONTENT_WIDTH / 3;
  fields.forEach(([label, value], index) => {
    // Name spans two columns on the first row.
    const col = index === 0 ? 0 : (index + 1) % 3;
    const row = index === 0 ? 0 : Math.floor((index + 1) / 3);
    const x = MARGIN + col * columnWidth;
    const y = top + row * STUDENT_BLOCK.rowHeight;
    const width = index === 0 ? columnWidth * 2 - 8 : columnWidth - 8;
    doc.font(FONTS.body).fontSize(7.5).fillColor(COLOR.inkMuted).text(label, x, y, { width });
    doc.fillColor(COLOR.ink);
    fitText(
      doc,
      value,
      x,
      y + 10,
      width,
      FONTS.semibold,
      STUDENT_BLOCK.nameFont,
      STUDENT_BLOCK.nameMinFont,
    );
  });
  return top + 2 * STUDENT_BLOCK.rowHeight + 8;
}

function drawTableHeader(doc: Doc, columns: Column[], top: number): number {
  let x = MARGIN;
  doc.font(FONTS.semibold).fontSize(7.5).fillColor(COLOR.brandDark);
  for (const column of columns) {
    // A label that does not fit splits at its last space ("Test 1" over "(20)"); one-line
    // labels sit on the lower line so they align with the second line of the others.
    const width = column.width - TABLE.cellPaddingX * 2;
    const split = column.label.lastIndexOf(' ');
    const lines =
      doc.widthOfString(column.label) > width && split > 0
        ? [column.label.slice(0, split), column.label.slice(split + 1)]
        : [column.label];
    lines.forEach((line, i) => {
      doc.text(line, x + TABLE.cellPaddingX, top + (lines.length === 2 ? 4 + i * 9 : 13), {
        width,
        align: column.align,
        lineBreak: false,
      });
    });
    x += column.width;
  }
  rule(doc, top, 1);
  const y = top + TABLE.headerHeight;
  rule(doc, y, 1);
  return y;
}

function cellsFor(subject: ReportCard['subjects'][number]): Record<ColumnKey, string> {
  return {
    subject: subject.name,
    test1: formatComponent(subject.test1),
    test2: formatComponent(subject.test2),
    exam: formatComponent(subject.exam),
    total: subject.total === null ? '—' : String(subject.total),
    classAverage: subject.classAverage === null ? '—' : subject.classAverage.toFixed(1),
    grade: subject.grade ?? '—',
    remark: subject.remark ?? '—',
  };
}

function drawRow(
  doc: Doc,
  columns: Column[],
  cells: Record<ColumnKey, string>,
  y: number,
  metrics: { rowHeight: number; fontSize: number },
): number {
  let x = MARGIN;
  const textY = y + (metrics.rowHeight - metrics.fontSize) / 2 - 1;
  for (const column of columns) {
    const strong = column.key === 'total' || column.key === 'grade';
    const width = column.width - TABLE.cellPaddingX * 2;
    doc.font(strong ? FONTS.semibold : FONTS.body).fillColor(COLOR.ink);
    const text = fitLine(doc, cells[column.key], width, metrics.fontSize, CELL_MIN_FONT);
    doc.text(text, x + TABLE.cellPaddingX, textY, {
      width,
      align: column.align,
      lineBreak: false,
      features: column.align === 'right' ? TNUM : [],
    });
    x += column.width;
  }
  const bottom = y + metrics.rowHeight;
  rule(doc, bottom, 0.4, COLOR.line);
  return bottom;
}

interface Cursor {
  y: number;
}

function drawTable(doc: Doc, card: ReportCard, cursor: Cursor, newPage: () => number): void {
  const columns = columnsFor(card);
  const metrics = rowMetrics(card.subjects.length);
  let y = drawTableHeader(doc, columns, cursor.y);
  let rowsOnPage = 0;
  for (const subject of card.subjects) {
    if (rowsOnPage === TABLE.maxRowsPerPage || y + metrics.rowHeight > CONTENT_BOTTOM) {
      rule(doc, y, 1);
      y = drawTableHeader(doc, columns, newPage());
      rowsOnPage = 0;
    }
    y = drawRow(doc, columns, cellsFor(subject), y, metrics);
    rowsOnPage += 1;
  }
  rule(doc, y, 1);
  cursor.y = y + 14;
}

function summaryItems(card: ReportCard): [string, string][] {
  const { summary } = card;
  const items: [string, string][] = [
    ['Total', `${summary.totalObtained} / ${summary.totalPossible}`],
    ['Average', summary.average === null ? '—' : summary.average.toFixed(2)],
    ['Subjects offered', String(summary.subjectsOffered)],
  ];
  if (summary.position !== null) {
    items.push(['Position in class', `${ordinal(summary.position)} of ${summary.outOf}`]);
  }
  return items;
}

const SUMMARY_HEIGHT = 36;

function drawSummary(doc: Doc, card: ReportCard, cursor: Cursor, newPage: () => number): void {
  const items = summaryItems(card);
  const gradeKey = card.show.grade
    ? `Grade key:  ${card.gradeKey.map((b) => `${b.grade} ${b.minScore}–${b.maxScore} ${b.remark}`).join('    ')}`
    : null;
  const incomplete = card.summary.complete
    ? null
    : 'Subjects marked "—" were not complete when the results were published.';
  doc.font(FONTS.medium).fontSize(7.5);
  const notesHeight = [gradeKey, incomplete]
    .filter((t): t is string => t !== null)
    .reduce((h, t) => h + doc.heightOfString(t, { width: CONTENT_WIDTH }) + 4, 0);
  if (cursor.y + SUMMARY_HEIGHT + notesHeight > CONTENT_BOTTOM) cursor.y = newPage();

  const top = cursor.y;
  const width = CONTENT_WIDTH / items.length;
  items.forEach(([label, value], index) => {
    const x = MARGIN + index * width;
    doc.font(FONTS.body).fontSize(7.5).fillColor(COLOR.inkMuted).text(label, x, top, { width });
    doc
      .font(FONTS.bold)
      .fontSize(13)
      .fillColor(COLOR.brandDark)
      .text(value, x, top + 10, { width, features: TNUM, lineBreak: false });
  });
  let y = top + SUMMARY_HEIGHT;
  for (const note of [gradeKey, incomplete]) {
    if (!note) continue;
    doc
      .font(FONTS.medium)
      .fontSize(7.5)
      .fillColor(COLOR.inkMuted)
      .text(note, MARGIN, y, { width: CONTENT_WIDTH });
    y = doc.y + 4;
  }
  cursor.y = y + 10;
}

function drawComment(
  doc: Doc,
  label: string,
  text: string,
  cursor: Cursor,
  newPage: () => number,
): void {
  doc.font(FONTS.body).fontSize(9.5);
  const height = 12 + doc.heightOfString(text, { width: CONTENT_WIDTH, lineGap: 2 }) + 20;
  if (cursor.y + height > CONTENT_BOTTOM) cursor.y = newPage();
  doc
    .font(FONTS.semibold)
    .fontSize(8.5)
    .fillColor(COLOR.brandDark)
    .text(label, MARGIN, cursor.y, { width: CONTENT_WIDTH });
  doc
    .font(FONTS.body)
    .fontSize(9.5)
    .fillColor(COLOR.ink)
    .text(text, MARGIN, doc.y + 3, { width: CONTENT_WIDTH, lineGap: 2 });
  const bottom = doc.y + 8;
  rule(doc, bottom, 0.4, COLOR.line);
  cursor.y = bottom + 12;
}

function drawClosing(doc: Doc, card: ReportCard, cursor: Cursor, newPage: () => number): void {
  drawComment(
    doc,
    "Class teacher's comment",
    card.comments.classTeacher ?? 'No comment.',
    cursor,
    newPage,
  );
  if (card.show.principalComment) {
    drawComment(
      doc,
      "Principal's comment",
      card.comments.principal ?? 'No comment.',
      cursor,
      newPage,
    );
  }
  if (card.term.nextTermBegins) {
    if (cursor.y + 14 > CONTENT_BOTTOM) cursor.y = newPage();
    doc
      .font(FONTS.semibold)
      .fontSize(9.5)
      .fillColor(COLOR.ink)
      .text(`Next term begins: ${formatDisplayDate(card.term.nextTermBegins)}`, MARGIN, cursor.y, {
        width: CONTENT_WIDTH,
      });
    cursor.y = doc.y + 8;
  }
}

/**
 * Draws one report card starting on the document's current (empty) page; adds continuation
 * pages as needed. Used for single cards and the whole-class document (one card after another).
 */
export function drawReportCard(doc: Doc, card: ReportCard, opts: ReportCardRenderOptions): void {
  decoratePage(doc, card, opts);
  const newPage = (): number => {
    doc.addPage();
    decoratePage(doc, card, opts);
    return drawContinuationHeader(doc, card);
  };
  const cursor: Cursor = { y: drawHeader(doc, card, opts) };
  cursor.y = drawStudentBlock(doc, card, cursor.y);
  drawTable(doc, card, cursor, newPage);
  drawSummary(doc, card, cursor, newPage);
  drawClosing(doc, card, cursor, newPage);
}

export function documentOptions(title: string, author: string): PDFKit.PDFDocumentOptions {
  return { size: 'A4', margin: MARGIN, info: { Title: title, Author: author } };
}

export function reportCardTitle(card: ReportCard): string {
  return `Report Card: ${fullName(card)}, ${card.term.name} ${card.term.sessionName}`;
}

/** Renders one A4 portrait report card. Pure: view model in, PDF bytes out (ADR-0011). */
export function renderReportCard(card: ReportCard, opts: ReportCardRenderOptions): Promise<Buffer> {
  return renderPdf(documentOptions(reportCardTitle(card), card.school.name), (doc) =>
    drawReportCard(doc, card, opts),
  );
}

/**
 * The whole-class document (BE-5.2): one card after another, each starting on a fresh page.
 * `onCard` is called after each card (for job progress).
 */
export function renderReportCards(
  cards: readonly { card: ReportCard; watermark: boolean }[],
  logo: Buffer | null,
  title: string,
  onCard?: (done: number) => void,
): Promise<Buffer> {
  const author = cards[0]?.card.school.name ?? '';
  return renderPdf(documentOptions(title, author), (doc) => {
    cards.forEach(({ card, watermark }, index) => {
      if (index > 0) doc.addPage();
      drawReportCard(doc, card, { logo, watermark });
      onCard?.(index + 1);
    });
  });
}
