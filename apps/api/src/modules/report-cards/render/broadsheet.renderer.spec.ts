import { PDFParse } from 'pdf-parse';
import { buildBroadsheetFixture } from './broadsheet.fixture';
import { broadsheetLayout, renderBroadsheet } from './broadsheet.renderer';

async function extract(pdf: Buffer): Promise<{ pages: number; pageTexts: string[] }> {
  const parser = new PDFParse({ data: new Uint8Array(pdf) });
  try {
    const result = await parser.getText();
    return { pages: result.total, pageTexts: result.pages.map((p) => p.text) };
  } finally {
    await parser.destroy();
  }
}

describe('broadsheet layout', () => {
  it('fits 20 subjects across one landscape page at 9 pt', () => {
    const layout = broadsheetLayout(20, 45, 'totals');
    expect(layout.fontSize).toBe(9);
    expect(layout.subjectGroups).toHaveLength(1);
  });

  it('shrinks the font before splitting, never below 7 pt', () => {
    expect(broadsheetLayout(24, 10, 'totals').fontSize).toBeLessThan(9);
    const split = broadsheetLayout(14, 10, 'components');
    expect(split.fontSize).toBe(7);
    expect(split.subjectGroups.length).toBeGreaterThan(1);
    expect(split.subjectGroups.flat()).toEqual(Array.from({ length: 14 }, (_, i) => i));
  });
});

describe('renderBroadsheet', () => {
  it('prints 20 subjects × 45 students on 2 A4 landscape pages with the header repeated', async () => {
    const sheet = buildBroadsheetFixture(20, 45);
    const pdf = await renderBroadsheet(sheet);
    const { pages, pageTexts } = await extract(pdf);
    expect(pages).toBe(broadsheetLayout(20, 45, 'totals').pages);
    expect(pages).toBe(2);
    expect(pdf.toString('latin1')).toMatch(/\/MediaBox \[0 0 841\.89 595\.28\]/);
    for (const text of pageTexts) {
      expect(text).toContain('Broadsheet: SS2 A, First Term 2026/2027');
      expect(text).toContain('Position');
    }
    expect(pageTexts[0]).toContain('ADEYEMI0 Oluwaseun Kehinde');
    expect(pageTexts[1]).toContain('ADEYEMI44 Oluwaseun Kehinde');
    expect(pageTexts[1]).toContain('Class average');
    expect(pageTexts[1]).toContain('Page 2 of 2');
  });

  it('splits subject columns across pages with names repeated', async () => {
    const sheet = buildBroadsheetFixture(14, 12, 'components');
    const { pages, pageTexts } = await extract(await renderBroadsheet(sheet));
    const layout = broadsheetLayout(14, 12, 'components');
    expect(pages).toBe(layout.pages);
    expect(pageTexts[0]).toContain(`Subjects 1 to ${layout.subjectGroups[0]!.length} of 14`);
    for (const text of pageTexts) expect(text).toContain('ADEYEMI11 Oluwaseun Kehinde');
    expect(pageTexts[0]).toContain('ABS');
  });
});
