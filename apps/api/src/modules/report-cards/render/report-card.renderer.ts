import {
  type ComponentScore,
  formatDisplayDate,
  MAX_TOTAL,
  ordinal,
  type ReportCard,
  SCORE_LIMITS,
  TRAIT_MAX,
  todayInLagos,
} from '@asafa/shared';
import { A4, fitLine, PDF_COLOR, PDF_FONTS, renderPdf } from '../../../infra/pdf/pdf.util';

// ---------------------------------------------------------------------------------------------
// Layout constants (ADR-0011): the school's template (13 Dec 2026) in our own design tokens.
// Units are PDF points (1/72 inch). A4 portrait = 595.28 x 841.89. One page holds up to 14
// subjects with every section; more subjects shrink the rows, then continue on a second page.
// ---------------------------------------------------------------------------------------------
const FONTS = PDF_FONTS;
const COLOR = PDF_COLOR;

const MARGIN = 36;
const CONTENT_WIDTH = A4.width - MARGIN * 2;
const FOOTER_HEIGHT = 14;
/** Lowest y content may reach; the footer sits below it. */
const CONTENT_BOTTOM = A4.height - MARGIN - FOOTER_HEIGHT;

const CREST = { size: 56 };
const TITLE_BLOCK_WIDTH = 170;
const STUDENT_BLOCK = { rowHeight: 26, padding: 8, labelFont: 7, valueFont: 10, minFont: 8 };
/**
 * The student's photo (ADR-0023), at the right end of the student block: passport proportions
 * (3:4), about 19 x 25 mm. Only when the card carries one; otherwise the block is unchanged.
 */
const PHOTO = { width: 54, height: 72, inset: 4, gap: 10 };
const GAP = 10;

/**
 * Subject rows. Up to `roomyRows` subjects use the roomy size; from there to `maxRowsPerPage`
 * the size shrinks linearly to the compact size. More subjects than `maxRowsPerPage` continue
 * on the next page with the headers repeated.
 */
const TABLE = {
  headerHeight: 24,
  cellPaddingX: 5,
  roomyRows: 10,
  maxRowsPerPage: 20,
  roomy: { rowHeight: 18, fontSize: 9.5 },
  compact: { rowHeight: 14, fontSize: 8.5 },
  widths: {
    serial: 30,
    score: 40,
    total: 44,
    grade: 38,
    classAverage: 42,
    position: 46,
  },
} as const;

/** Long subject names shrink to this before being cut. */
const CELL_MIN_FONT = 7.5;

const PANEL = { headerHeight: 18, rowHeight: 15, padding: 8, fontSize: 8.5, valueWidth: 30 };
const SIGNATURE = { width: 110, height: 30 };
const REMARK = { font: 9, lineGap: 1.5, minTextHeight: 24 };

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
  | 'serial'
  | 'subject'
  | 'test1'
  | 'test2'
  | 'exam'
  | 'total'
  | 'grade'
  | 'classAverage'
  | 'position';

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

/** Columns follow the school's show settings; the subject name takes the spare width. */
function columnsFor(card: ReportCard): Column[] {
  const w = TABLE.widths;
  const columns: Column[] = [
    { key: 'serial', label: 'S/N', width: w.serial, align: 'left' },
    { key: 'subject', label: 'Subject', width: 0, align: 'left' },
    { key: 'test1', label: `Test 1 (${SCORE_LIMITS.test1})`, width: w.score, align: 'right' },
    { key: 'test2', label: `Test 2 (${SCORE_LIMITS.test2})`, width: w.score, align: 'right' },
    { key: 'exam', label: `Exam (${SCORE_LIMITS.exam})`, width: w.score, align: 'right' },
    { key: 'total', label: `Total (${MAX_TOTAL})`, width: w.total, align: 'right' },
  ];
  if (card.show.grade) {
    columns.push({ key: 'grade', label: 'Grade', width: w.grade, align: 'center' });
  }
  if (card.show.classAverage) {
    columns.push({
      key: 'classAverage',
      label: 'Class avg',
      width: w.classAverage,
      align: 'right',
    });
  }
  if (card.show.position) {
    columns.push({ key: 'position', label: 'Position', width: w.position, align: 'right' });
  }
  const used = columns.reduce((sum, c) => sum + c.width, 0);
  columns[1] = { ...columns[1]!, width: CONTENT_WIDTH - used };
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

function hline(
  doc: Doc,
  y: number,
  width: number,
  color: string = COLOR.brand,
  x = MARGIN,
  length = CONTENT_WIDTH,
): void {
  doc
    .moveTo(x, y)
    .lineTo(x + length, y)
    .lineWidth(width)
    .strokeColor(color)
    .stroke();
}

function box(doc: Doc, x: number, y: number, w: number, h: number): void {
  doc.roundedRect(x, y, w, h, 4).lineWidth(0.6).strokeColor(COLOR.line).stroke();
}

/** A heading inside a panel: brand text over a thin brand rule. */
function panelHeading(doc: Doc, label: string, x: number, y: number, w: number): number {
  doc
    .font(FONTS.semibold)
    .fontSize(8.5)
    .fillColor(COLOR.brandDark)
    .text(label, x + PANEL.padding, y + 5, {
      width: w - PANEL.padding * 2,
      lineBreak: false,
    });
  hline(doc, y + PANEL.headerHeight, 0.6, COLOR.line, x, w);
  return y + PANEL.headerHeight;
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

/** A data URI's image as a Buffer for PDFKit, or null if it is not one. */
function imageBuffer(dataUri: string | null): Buffer | null {
  if (!dataUri) return null;
  const comma = dataUri.indexOf(',');
  return comma > 0 ? Buffer.from(dataUri.slice(comma + 1), 'base64') : null;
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

/** Crest, school details on the left; the card's title, term and session on the right. */
function drawHeader(doc: Doc, card: ReportCard, opts: ReportCardRenderOptions): number {
  const top = MARGIN;
  drawCrest(doc, opts.logo, MARGIN, top);
  const textX = MARGIN + CREST.size + 12;
  const textWidth = CONTENT_WIDTH - CREST.size - 12 - TITLE_BLOCK_WIDTH - 8;

  doc.font(FONTS.displayBold).fontSize(19).fillColor(COLOR.brandDark);
  doc.text(card.school.name, textX, top, { width: textWidth });
  doc.font(FONTS.medium).fontSize(8.5).fillColor(COLOR.brand);
  if (card.school.tagline) doc.text(card.school.tagline, textX, doc.y + 1, { width: textWidth });
  doc.font(FONTS.body).fontSize(8.5).fillColor(COLOR.inkMuted);
  if (card.school.motto) {
    doc.text(`Motto: ${card.school.motto}`, textX, doc.y + 1, { width: textWidth });
  }
  const contact = [card.school.address, card.school.phone].filter(Boolean).join('. ');
  doc.text(contact, textX, doc.y + 1, { width: textWidth });
  const leftBottom = doc.y;

  const titleX = MARGIN + CONTENT_WIDTH - TITLE_BLOCK_WIDTH;
  doc
    .font(FONTS.displayBold)
    .fontSize(13)
    .fillColor(COLOR.brandDark)
    .text("Student's Report Card", titleX, top + 4, {
      width: TITLE_BLOCK_WIDTH,
      align: 'right',
    });
  doc
    .font(FONTS.semibold)
    .fontSize(10)
    .fillColor(COLOR.ink)
    .text(`${card.term.name}, ${card.term.sessionName}`, titleX, doc.y + 2, {
      width: TITLE_BLOCK_WIDTH,
      align: 'right',
    });

  const y = Math.max(leftBottom, doc.y, top + CREST.size * 1.05) + 8;
  hline(doc, y, 1.4);
  return y + GAP;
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
  hline(doc, y, 1);
  return y + 12;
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
  align: 'left' | 'right' | 'center' = 'left',
): void {
  doc.font(font);
  const text = fitLine(doc, value, width, size, minSize);
  doc.text(text, x, y, { width, lineBreak: false, align });
}

/** The card's photo as JPEG bytes (the only format it is made in), or null. */
function photoBytes(card: ReportCard): Buffer | null {
  const data = imageBuffer(card.photo);
  const isJpeg =
    data && data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  return isJpeg ? data : null;
}

/**
 * Name, Admission Number, Class; Session, Term. The term is text, never checkboxes. With a
 * photo, the fields share the width left of it and the block grows to the photo's height.
 */
function drawStudentBlock(doc: Doc, card: ReportCard, top: number): number {
  const rows: [string, string, number][][] = [
    [
      ['Student’s name', fullName(card), 2],
      ['Admission Number', card.student.admissionNumber, 1],
      ['Class', card.class.name, 1],
    ],
    [
      ['Session', card.term.sessionName, 1],
      ['Term', card.term.name, 1],
    ],
  ];
  const photo = photoBytes(card);
  const fieldsHeight = rows.length * STUDENT_BLOCK.rowHeight + STUDENT_BLOCK.padding;
  const height = photo ? Math.max(fieldsHeight, PHOTO.height + PHOTO.inset * 2) : fieldsHeight;
  /** The fields sit in the middle of a block made taller by the photo. */
  const fieldsTop = top + (height - fieldsHeight) / 2;
  box(doc, MARGIN, top, CONTENT_WIDTH, height);
  const inner = CONTENT_WIDTH - STUDENT_BLOCK.padding * 2 - (photo ? PHOTO.width + PHOTO.gap : 0);
  const colWidth = inner / 4;
  rows.forEach((fields, row) => {
    let col = 0;
    for (const [label, value, span] of fields) {
      const x = MARGIN + STUDENT_BLOCK.padding + col * colWidth;
      const y = fieldsTop + STUDENT_BLOCK.padding / 2 + 3 + row * STUDENT_BLOCK.rowHeight;
      const width = colWidth * span - 8;
      doc
        .font(FONTS.body)
        .fontSize(STUDENT_BLOCK.labelFont)
        .fillColor(COLOR.inkMuted)
        .text(label, x, y, { width, lineBreak: false });
      doc.fillColor(COLOR.ink);
      fitText(
        doc,
        value,
        x,
        y + 9,
        width,
        FONTS.semibold,
        STUDENT_BLOCK.valueFont,
        STUDENT_BLOCK.minFont,
      );
      col += span;
    }
  });
  if (photo) {
    const x = MARGIN + CONTENT_WIDTH - PHOTO.inset - PHOTO.width;
    const y = top + (height - PHOTO.height) / 2;
    try {
      doc.image(photo, x, y, {
        cover: [PHOTO.width, PHOTO.height],
        align: 'center',
        valign: 'center',
      });
    } catch {
      // A damaged image must not stop a report card printing; the frame stays empty.
    }
    doc.rect(x, y, PHOTO.width, PHOTO.height).lineWidth(0.6).strokeColor(COLOR.line).stroke();
  }
  return top + height + GAP;
}

function drawTableHeader(doc: Doc, columns: Column[], top: number): number {
  doc.save().rect(MARGIN, top, CONTENT_WIDTH, TABLE.headerHeight).fill(COLOR.fill).restore();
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
      doc.text(line, x + TABLE.cellPaddingX, top + (lines.length === 2 ? 4 + i * 9 : 12), {
        width,
        align: column.align,
        lineBreak: false,
      });
    });
    x += column.width;
  }
  hline(doc, top, 1);
  const y = top + TABLE.headerHeight;
  hline(doc, y, 1);
  return y;
}

function cellsFor(
  subject: ReportCard['subjects'][number],
  index: number,
): Record<ColumnKey, string> {
  return {
    serial: String(index + 1),
    subject: subject.name,
    test1: formatComponent(subject.test1),
    test2: formatComponent(subject.test2),
    exam: formatComponent(subject.exam),
    total: subject.total === null ? '—' : String(subject.total),
    grade: subject.grade ?? '—',
    classAverage: subject.classAverage === null ? '—' : subject.classAverage.toFixed(1),
    position: subject.position === null ? '—' : ordinal(subject.position),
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
    const strong = column.key === 'total' || column.key === 'grade' || column.key === 'subject';
    const muted = column.key === 'serial';
    const width = column.width - TABLE.cellPaddingX * 2;
    doc.font(strong ? FONTS.semibold : FONTS.body).fillColor(muted ? COLOR.inkMuted : COLOR.ink);
    const text = fitLine(doc, cells[column.key], width, metrics.fontSize, CELL_MIN_FONT);
    doc.text(text, x + TABLE.cellPaddingX, textY, {
      width,
      align: column.align,
      lineBreak: false,
      features: column.align === 'left' ? [] : TNUM,
    });
    x += column.width;
  }
  const bottom = y + metrics.rowHeight;
  hline(doc, bottom, 0.4, COLOR.line);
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
  card.subjects.forEach((subject, index) => {
    if (rowsOnPage === TABLE.maxRowsPerPage || y + metrics.rowHeight > CONTENT_BOTTOM) {
      hline(doc, y, 1);
      y = drawTableHeader(doc, columns, newPage());
      rowsOnPage = 0;
    }
    y = drawRow(doc, columns, cellsFor(subject, index), y, metrics);
    rowsOnPage += 1;
  });
  hline(doc, y, 1);
  cursor.y = y + 5;
}

/** Grade key (one line) and, for an incomplete card, why some cells show a dash. */
function drawTableNotes(doc: Doc, card: ReportCard, cursor: Cursor, newPage: () => number): void {
  const notes = [
    card.show.grade && card.gradeKey.length > 0
      ? `Grade key:  ${card.gradeKey.map((b) => `${b.grade} ${b.minScore}–${b.maxScore} ${b.remark}`).join('   ·   ')}`
      : null,
    card.summary.complete
      ? null
      : `Subjects marked "—" were not complete (${card.summary.subjectsComplete} of ${card.summary.subjectsOffered} complete).`,
  ].filter((t): t is string => t !== null);
  doc.font(FONTS.medium).fontSize(7.5);
  const height = notes.reduce((h, t) => h + doc.heightOfString(t, { width: CONTENT_WIDTH }) + 3, 0);
  if (cursor.y + height > CONTENT_BOTTOM) cursor.y = newPage();
  for (const note of notes) {
    doc
      .font(FONTS.medium)
      .fontSize(7.5)
      .fillColor(COLOR.inkMuted)
      .text(note, MARGIN, cursor.y, { width: CONTENT_WIDTH });
    cursor.y = doc.y + 3;
  }
  cursor.y += GAP - 3;
}

function summaryItems(card: ReportCard): [string, string][] {
  const { summary } = card;
  const items: [string, string][] = [
    ['Total score', `${summary.totalObtained} / ${summary.totalPossible}`],
    ['Average', summary.average === null ? '—' : summary.average.toFixed(2)],
  ];
  if (card.show.position) {
    items.push([
      'Position in class',
      summary.position === null ? 'Not ranked' : ordinal(summary.position),
    ]);
  }
  items.push(['Number of students', String(summary.outOf)]);
  return items;
}

const SUMMARY_HEIGHT = 34;

/** Total, average, position and number of students, between two thin rules. */
function drawSummary(doc: Doc, card: ReportCard, cursor: Cursor, newPage: () => number): void {
  if (cursor.y + SUMMARY_HEIGHT > CONTENT_BOTTOM) cursor.y = newPage();
  const items = summaryItems(card);
  const top = cursor.y;
  const width = CONTENT_WIDTH / items.length;
  box(doc, MARGIN, top, CONTENT_WIDTH, SUMMARY_HEIGHT);
  items.forEach(([label, value], index) => {
    const x = MARGIN + index * width + 10;
    doc
      .font(FONTS.body)
      .fontSize(7)
      .fillColor(COLOR.inkMuted)
      .text(label, x, top + 6, { width: width - 14, lineBreak: false });
    doc
      .font(FONTS.bold)
      .fontSize(12)
      .fillColor(COLOR.brandDark)
      .text(value, x, top + 16, { width: width - 14, features: TNUM, lineBreak: false });
  });
  cursor.y = top + SUMMARY_HEIGHT + GAP;
}

/**
 * One ruled line in a panel: label from `labelX`, figure right-aligned at `right`, and a thin
 * rule from `ruleX1` to `ruleX2` under it unless it is the last line of its column.
 */
function ruledRow(
  doc: Doc,
  row: { label: string; value: number | null; y: number; ruled: boolean },
  labelX: number,
  right: number,
  ruleX1: number,
  ruleX2: number,
): void {
  const textY = row.y + (PANEL.rowHeight - PANEL.fontSize) / 2;
  doc
    .font(FONTS.body)
    .fontSize(PANEL.fontSize)
    .fillColor(COLOR.ink)
    .text(row.label, labelX, textY, {
      width: right - labelX - PANEL.valueWidth - 4,
      lineBreak: false,
    });
  doc
    .font(FONTS.semibold)
    .text(row.value === null ? '—' : String(row.value), right - PANEL.valueWidth, textY, {
      width: PANEL.valueWidth,
      align: 'right',
      lineBreak: false,
      features: TNUM,
    });
  if (row.ruled) hline(doc, row.y + PANEL.rowHeight, 0.4, COLOR.line, ruleX1, ruleX2 - ruleX1);
}

/**
 * Affective domain beside attendance (days). Scores only (the heading says out of 10), in two
 * ruled columns of three, with no bars to save ink; attendance has the same ruled lines, so both
 * panels are three lines tall.
 */
function drawPanels(doc: Doc, card: ReportCard, cursor: Cursor, newPage: () => number): void {
  const traitRows = Math.ceil(card.affective.length / 2);
  const rows = Math.max(traitRows, 3);
  const height = PANEL.headerHeight + rows * PANEL.rowHeight + PANEL.padding / 2;
  if (cursor.y + height > CONTENT_BOTTOM) cursor.y = newPage();
  const top = cursor.y;
  const leftWidth = CONTENT_WIDTH * 0.58;
  const rightX = MARGIN + leftWidth + GAP;
  const rightWidth = CONTENT_WIDTH - leftWidth - GAP;
  const bodyTop = top + PANEL.headerHeight;

  box(doc, MARGIN, top, leftWidth, height);
  panelHeading(doc, `Affective domain (out of ${TRAIT_MAX})`, MARGIN, top, leftWidth);
  const columnWidth = leftWidth / 2;
  const middle = MARGIN + columnWidth;
  card.affective.forEach((trait, index) => {
    const second = index >= traitRows;
    const line = second ? index - traitRows : index;
    const last = line === traitRows - 1 || index === card.affective.length - 1;
    ruledRow(
      doc,
      { label: trait.label, value: trait.value, y: bodyTop + line * PANEL.rowHeight, ruled: !last },
      (second ? middle : MARGIN) + PANEL.padding,
      second ? MARGIN + leftWidth - PANEL.padding : middle - PANEL.padding,
      second ? middle : MARGIN + PANEL.padding,
      second ? MARGIN + leftWidth - PANEL.padding : middle,
    );
  });
  if (card.affective.length > traitRows) {
    doc
      .moveTo(middle, bodyTop + 3)
      .lineTo(middle, bodyTop + traitRows * PANEL.rowHeight - 3)
      .lineWidth(0.4)
      .strokeColor(COLOR.line)
      .stroke();
  }

  box(doc, rightX, top, rightWidth, height);
  panelHeading(doc, 'Attendance (days)', rightX, top, rightWidth);
  const { attendance } = card;
  const figures: [string, number | null][] = [
    ['Times school opened', attendance.opened],
    ['Times present', attendance.present],
    ['Times absent', attendance.absent],
  ];
  figures.forEach(([label, value], index) => {
    ruledRow(
      doc,
      { label, value, y: bodyTop + index * PANEL.rowHeight, ruled: index < figures.length - 1 },
      rightX + PANEL.padding,
      rightX + rightWidth - PANEL.padding,
      rightX + PANEL.padding,
      rightX + rightWidth - PANEL.padding,
    );
  });
  cursor.y = top + height + GAP;
}

/** Both remarks side by side, each signed: the class teacher's and the head teacher's. */
function drawRemarks(doc: Doc, card: ReportCard, cursor: Cursor, newPage: () => number): void {
  const width = (CONTENT_WIDTH - GAP) / 2;
  const textWidth = width - PANEL.padding * 2;
  const { classTeacher, head } = card.signatures;
  const boxes = [
    {
      title: "Class teacher's remark",
      text: card.comments.classTeacher ?? 'No remark.',
      image: classTeacher?.image ?? null,
      caption: classTeacher ? `${classTeacher.name}, Class teacher` : 'Class teacher',
    },
    {
      title: `${head.title}'s remark`,
      text: card.comments.head ?? 'No remark.',
      image: head.image,
      caption: head.title,
    },
  ];
  doc.font(FONTS.body).fontSize(REMARK.font);
  const textHeight = Math.max(
    REMARK.minTextHeight,
    ...boxes.map((b) => doc.heightOfString(b.text, { width: textWidth, lineGap: REMARK.lineGap })),
  );
  const height = PANEL.headerHeight + 6 + textHeight + 6 + SIGNATURE.height + 16;
  if (cursor.y + height > CONTENT_BOTTOM) cursor.y = newPage();
  const top = cursor.y;

  boxes.forEach((b, i) => {
    const x = MARGIN + i * (width + GAP);
    box(doc, x, top, width, height);
    let y = panelHeading(doc, b.title, x, top, width) + 6;
    doc
      .font(FONTS.body)
      .fontSize(REMARK.font)
      .fillColor(COLOR.ink)
      .text(b.text, x + PANEL.padding, y, { width: textWidth, lineGap: REMARK.lineGap });
    y += textHeight + 6;
    const signatureX = x + PANEL.padding;
    const buffer = imageBuffer(b.image);
    if (buffer) {
      try {
        doc.image(buffer, signatureX, y, {
          fit: [SIGNATURE.width, SIGNATURE.height],
          valign: 'bottom',
        });
      } catch {
        // An unreadable signature must not stop a report card printing: leave the line blank.
      }
    }
    const lineY = y + SIGNATURE.height + 1;
    hline(doc, lineY, 0.6, COLOR.inkMuted, signatureX, SIGNATURE.width + 30);
    fitText(
      doc.fillColor(COLOR.inkMuted),
      `Signature: ${b.caption}`,
      signatureX,
      lineY + 3,
      textWidth,
      FONTS.body,
      7.5,
      6.5,
    );
  });
  cursor.y = top + height + GAP;
}

function drawNextTerm(doc: Doc, card: ReportCard, cursor: Cursor, newPage: () => number): void {
  if (!card.term.nextTermBegins) return;
  if (cursor.y + 14 > CONTENT_BOTTOM) cursor.y = newPage();
  doc
    .font(FONTS.semibold)
    .fontSize(9.5)
    .fillColor(COLOR.brandDark)
    .text(`Next term begins: ${formatDisplayDate(card.term.nextTermBegins)}`, MARGIN, cursor.y, {
      width: CONTENT_WIDTH,
      align: 'right',
    });
  cursor.y = doc.y + 6;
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
  drawTableNotes(doc, card, cursor, newPage);
  drawSummary(doc, card, cursor, newPage);
  drawPanels(doc, card, cursor, newPage);
  drawRemarks(doc, card, cursor, newPage);
  drawNextTerm(doc, card, cursor, newPage);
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
