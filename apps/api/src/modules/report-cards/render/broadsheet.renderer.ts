import {
  type Broadsheet,
  type BroadsheetCell,
  type ComponentScore,
  formatDisplayDate,
  ordinal,
  todayInLagos,
} from '@asafa/shared';
import { fitLine, PDF_COLOR, PDF_FONTS, renderPdf } from '../../../infra/pdf/pdf.util';
import { broadsheetName, broadsheetTitle } from '../broadsheet';

// ---------------------------------------------------------------------------------------------
// Layout constants (ADR-0011). A4 landscape, in PDF points.
// ---------------------------------------------------------------------------------------------
const FONTS = PDF_FONTS;
const COLOR = PDF_COLOR;

const PAGE = { width: 841.89, height: 595.28 };
const MARGIN = 28;
const CONTENT_WIDTH = PAGE.width - MARGIN * 2;
const PAGE_HEADER_HEIGHT = 36;
const FOOTER_HEIGHT = 14;

/** Font size for the table: from `max` down to `min` before subject columns split across pages. */
const FONT = { max: 9, min: 7, step: 0.5, summaryMin: 6 };
const CELL_PAD = 2.5;
/** A value column fits "100" or "ABS": about 2.4 em plus padding. */
const valueColumnWidth = (fontSize: number): number => fontSize * 2.4 + CELL_PAD * 2;
const rowHeight = (fontSize: number): number => fontSize + 5;

const FIXED = { number: 18, name: 128 };
const SUMMARY = { total: 34, average: 36, position: 30 };
const FIXED_WIDTH = FIXED.number + FIXED.name;
const SUMMARY_WIDTH = SUMMARY.total + SUMMARY.average + SUMMARY.position;
const SUBJECTS_WIDTH = CONTENT_WIDTH - FIXED_WIDTH - SUMMARY_WIDTH;

/** Totals: subject names written upwards. Components: name row, then T1/T2/Ex/Tot row. */
const HEADER = { rotated: 96, groupRow: 14, subRow: 12 };
const COMPONENT_LABELS = ['T1', 'T2', 'Ex', 'Tot'] as const;
/** Class average, highest, lowest: printed after the last student of each column group. */
const SUMMARY_ROWS = 3;

// ---------------------------------------------------------------------------------------------

type Doc = PDFKit.PDFDocument;

export interface BroadsheetLayout {
  fontSize: number;
  /** Subject indexes per horizontal group; more than one group when columns are split. */
  subjectGroups: number[][];
  rowsPerPage: number;
  pagesPerGroup: number;
  pages: number;
}

/**
 * Pure: how the broadsheet falls onto pages. The font shrinks from 9 pt to 7 pt until every
 * subject fits across one page; past that, subjects are split into balanced groups, each
 * printed on its own pages with the name and summary columns repeated.
 */
export function broadsheetLayout(
  subjectCount: number,
  studentCount: number,
  detail: Broadsheet['detail'],
): BroadsheetLayout {
  const perSubject = detail === 'components' ? COMPONENT_LABELS.length : 1;
  const fits = (size: number) =>
    Math.max(1, Math.floor(SUBJECTS_WIDTH / (valueColumnWidth(size) * perSubject)));
  let fontSize: number = FONT.max;
  while (fontSize > FONT.min && fits(fontSize) < subjectCount) fontSize -= FONT.step;
  const perPage = fits(fontSize);
  const groupCount = Math.max(1, Math.ceil(subjectCount / perPage));
  const groupSize = Math.ceil(subjectCount / groupCount);
  const subjectGroups = Array.from({ length: groupCount }, (_, g) =>
    Array.from({ length: subjectCount }, (_, i) => i).slice(g * groupSize, (g + 1) * groupSize),
  );

  const headerHeight = detail === 'components' ? HEADER.groupRow + HEADER.subRow : HEADER.rotated;
  const tableBody =
    PAGE.height - MARGIN - FOOTER_HEIGHT - (MARGIN + PAGE_HEADER_HEIGHT) - headerHeight;
  const rowsPerPage = Math.floor(tableBody / rowHeight(fontSize));
  const pagesPerGroup = Math.max(1, Math.ceil((studentCount + SUMMARY_ROWS) / rowsPerPage));
  return {
    fontSize,
    subjectGroups,
    rowsPerPage,
    pagesPerGroup,
    pages: subjectGroups.length * pagesPerGroup,
  };
}

interface Column {
  width: number;
  align: 'left' | 'right' | 'center';
}

const score = (value: ComponentScore): string => (value === null ? '' : String(value));

function subjectTexts(cell: BroadsheetCell | null, components: boolean): string[] {
  const width = components ? COMPONENT_LABELS.length : 1;
  if (!cell) return Array<string>(width).fill(''); // Not offered: empty, not 0.
  const total = cell.total === null ? '—' : String(cell.total);
  if (!components || !cell.components) return [total];
  return [
    score(cell.components.test1),
    score(cell.components.test2),
    score(cell.components.exam),
    total,
  ];
}

function hline(doc: Doc, y: number, width: number, color: string, x1: number, x2: number): void {
  doc.moveTo(x1, y).lineTo(x2, y).lineWidth(width).strokeColor(color).stroke();
}

function drawPageHeader(doc: Doc, sheet: Broadsheet, groupLabel: string | null): void {
  doc
    .font(FONTS.displayBold)
    .fontSize(12)
    .fillColor(COLOR.brandDark)
    .text(`${sheet.school.name}. ${broadsheetTitle(sheet)}`, MARGIN, MARGIN, {
      width: CONTENT_WIDTH,
      lineBreak: false,
    });
  const notes = [
    `${sheet.summary.students} students`,
    `class average ${sheet.summary.classAverage?.toFixed(2) ?? '—'}`,
    groupLabel,
    sheet.published ? null : 'results not published',
  ].filter(Boolean);
  doc
    .font(FONTS.body)
    .fontSize(8)
    .fillColor(COLOR.inkMuted)
    .text(notes.join('. ') + '.', MARGIN, MARGIN + 16, { width: CONTENT_WIDTH, lineBreak: false });
}

function drawFooter(doc: Doc, sheet: Broadsheet, page: number, pages: number): void {
  const margins = doc.page.margins;
  doc.page.margins = { ...margins, bottom: 0 };
  doc
    .font(FONTS.body)
    .fontSize(7)
    .fillColor(COLOR.inkMuted)
    .text(
      `${broadsheetTitle(sheet)}. Page ${page} of ${pages}. Printed on ${formatDisplayDate(todayInLagos())}.`,
      MARGIN,
      PAGE.height - MARGIN - 6,
      { width: CONTENT_WIDTH, align: 'center', lineBreak: false },
    );
  doc.page.margins = margins;
}

/** Writes one line in a cell, fitted to the cell (shrinks to `minSize`, then cuts). */
function cellText(
  doc: Doc,
  value: string,
  x: number,
  y: number,
  column: Column,
  size: number,
  minSize: number,
): void {
  const width = column.width - CELL_PAD * 2;
  const text = fitLine(doc, value, width, size, minSize);
  doc.text(text, x + CELL_PAD, y, { width, align: column.align, lineBreak: false });
}

/** Renders the broadsheet as A4 landscape (BE-5.3). Pure: view model in, PDF bytes out. */
export function renderBroadsheet(sheet: Broadsheet): Promise<Buffer> {
  const components = sheet.detail === 'components';
  const perSubject = components ? COMPONENT_LABELS.length : 1;
  const layout = broadsheetLayout(sheet.subjects.length, sheet.students.length, sheet.detail);
  const { fontSize } = layout;
  const rowH = rowHeight(fontSize);
  const valueWidth = valueColumnWidth(fontSize);
  const headerHeight = components ? HEADER.groupRow + HEADER.subRow : HEADER.rotated;
  const left = MARGIN;

  return renderPdf(
    {
      size: 'A4',
      layout: 'landscape',
      margin: MARGIN,
      info: { Title: `${sheet.school.name}. ${broadsheetTitle(sheet)}`, Author: sheet.school.name },
    },
    (doc) => {
      let page = 0;
      layout.subjectGroups.forEach((group) => {
        const groupLabel =
          layout.subjectGroups.length > 1
            ? `Subjects ${group[0]! + 1} to ${group[group.length - 1]! + 1} of ${sheet.subjects.length}`
            : null;
        // Column x positions for this group.
        const subjectsX = left + FIXED_WIDTH;
        const summaryX = subjectsX + group.length * perSubject * valueWidth;
        const right = summaryX + SUMMARY_WIDTH;
        const valueColumn: Column = { width: valueWidth, align: 'right' };

        const drawTableHeader = (top: number): number => {
          const bottom = top + headerHeight;
          doc.font(FONTS.semibold).fontSize(fontSize).fillColor(COLOR.brandDark);
          const labelY = bottom - fontSize - 4;
          cellText(doc, 'No.', left, labelY, { width: FIXED.number, align: 'right' }, fontSize, 6);
          cellText(
            doc,
            'Name',
            left + FIXED.number,
            labelY,
            { width: FIXED.name, align: 'left' },
            fontSize,
            6,
          );
          group.forEach((s, i) => {
            const subject = sheet.subjects[s]!;
            const x = subjectsX + i * perSubject * valueWidth;
            if (components) {
              cellText(
                doc,
                subject.name,
                x,
                top + 3,
                { width: perSubject * valueWidth, align: 'center' },
                fontSize,
                6,
              );
              COMPONENT_LABELS.forEach((label, k) =>
                cellText(doc, label, x + k * valueWidth, labelY, valueColumn, fontSize, 6),
              );
            } else {
              // Written upwards from the bottom of the header, centred in the column.
              doc.save();
              doc.rotate(-90, { origin: [x + valueWidth / 2, bottom - 4] });
              const text = fitLine(doc, subject.name, headerHeight - 8, fontSize, 6);
              doc.text(text, x + valueWidth / 2, bottom - 4 - fontSize / 2, {
                width: headerHeight - 8,
                lineBreak: false,
              });
              doc.restore();
            }
          });
          const summaryLabels: [string, number][] = [
            ['Total', SUMMARY.total],
            ['Average', SUMMARY.average],
            ['Position', SUMMARY.position],
          ];
          let x = summaryX;
          for (const [label, width] of summaryLabels) {
            cellText(doc, label, x, labelY, { width, align: 'right' }, fontSize, 6);
            x += width;
          }
          hline(doc, top, 1, COLOR.brand, left, right);
          hline(doc, bottom, 1, COLOR.brand, left, right);
          return bottom;
        };

        const rows: (() => void)[] = [];
        let y = 0;
        const rowDrawer = (draw: () => void) => rows.push(draw);

        sheet.students.forEach((student, index) => {
          rowDrawer(() => {
            const textY = y + (rowH - fontSize) / 2 - 1;
            doc.font(FONTS.body).fillColor(COLOR.ink);
            cellText(
              doc,
              String(index + 1),
              left,
              textY,
              { width: FIXED.number, align: 'right' },
              fontSize,
              fontSize,
            );
            cellText(
              doc,
              broadsheetName(student),
              left + FIXED.number,
              textY,
              { width: FIXED.name, align: 'left' },
              fontSize,
              6,
            );
            group.forEach((s, i) => {
              const texts = subjectTexts(student.cells[s] ?? null, components);
              texts.forEach((text, k) => {
                const isTotal = k === texts.length - 1;
                doc.font(isTotal ? FONTS.semibold : FONTS.body);
                cellText(
                  doc,
                  text,
                  subjectsX + (i * perSubject + k) * valueWidth,
                  textY,
                  valueColumn,
                  fontSize,
                  6,
                );
              });
            });
            doc.font(FONTS.semibold);
            const summary = [
              String(student.totalObtained),
              student.average === null ? '—' : student.average.toFixed(2),
              student.position === null ? '—' : ordinal(student.position),
            ];
            let x = summaryX;
            summary.forEach((text, k) => {
              const width = [SUMMARY.total, SUMMARY.average, SUMMARY.position][k]!;
              cellText(doc, text, x, textY, { width, align: 'right' }, fontSize, 6);
              x += width;
            });
            hline(doc, y + rowH, 0.4, COLOR.line, left, right);
          });
        });

        const footers: [string, (s: Broadsheet['subjects'][number]) => string, string][] = [
          [
            'Class average',
            (s) => s.classAverage?.toFixed(2) ?? '—',
            sheet.summary.classAverage?.toFixed(2) ?? '—',
          ],
          ['Highest', (s) => (s.highest === null ? '—' : String(s.highest)), ''],
          ['Lowest', (s) => (s.lowest === null ? '—' : String(s.lowest)), ''],
        ];
        footers.forEach(([label, value, average]) => {
          rowDrawer(() => {
            const textY = y + (rowH - fontSize) / 2 - 1;
            doc.font(FONTS.semibold).fillColor(COLOR.brandDark);
            cellText(
              doc,
              label,
              left + FIXED.number,
              textY,
              { width: FIXED.name, align: 'left' },
              fontSize,
              6,
            );
            // Right-aligned under the total, using the subject's whole width (components).
            const span: Column = { width: perSubject * valueWidth, align: 'right' };
            group.forEach((s, i) => {
              const x = subjectsX + i * perSubject * valueWidth;
              cellText(doc, value(sheet.subjects[s]!), x, textY, span, fontSize, FONT.summaryMin);
            });
            if (average) {
              cellText(
                doc,
                average,
                summaryX + SUMMARY.total,
                textY,
                { width: SUMMARY.average, align: 'right' },
                fontSize,
                FONT.summaryMin,
              );
            }
          });
        });

        for (let start = 0; start < rows.length; start += layout.rowsPerPage) {
          if (page > 0) doc.addPage();
          page += 1;
          drawPageHeader(doc, sheet, groupLabel);
          drawFooter(doc, sheet, page, layout.pages);
          y = drawTableHeader(MARGIN + PAGE_HEADER_HEIGHT);
          for (const draw of rows.slice(start, start + layout.rowsPerPage)) {
            draw();
            y += rowH;
          }
          hline(doc, y, 1, COLOR.brand, left, right);
        }
      });
    },
  );
}
