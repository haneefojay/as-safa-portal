import { PDFParse } from 'pdf-parse';
import { reportCardFixture } from './report-card.fixture';
import { renderReportCard } from './report-card.renderer';

async function extract(pdf: Buffer): Promise<{ text: string; pages: number }> {
  const parser = new PDFParse({ data: new Uint8Array(pdf) });
  try {
    const result = await parser.getText();
    return { text: result.text, pages: result.total };
  } finally {
    await parser.destroy();
  }
}

describe('renderReportCard', () => {
  let pdf: Buffer;
  let text: string;
  let pages: number;

  beforeAll(async () => {
    pdf = await renderReportCard(reportCardFixture);
    ({ text, pages } = await extract(pdf));
  });

  it('produces a PDF', () => {
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  it('fits on one A4 page', () => {
    expect(pages).toBe(1);
    expect(pdf.toString('latin1')).toMatch(/\/MediaBox \[0 0 595\.28 841\.89\]/);
  });

  it('shows the student name with the surname first in capitals', () => {
    expect(text).toContain('BELLO Aisha Oluwaseun');
    expect(text).toContain('ASA/2023/0142');
  });

  it('shows every subject and its total', () => {
    for (const row of reportCardFixture.rows) {
      expect(text).toContain(row.subject);
    }
    // Mathematics: 18 + 19 + 55
    expect(text).toMatch(/Mathematics[\s\S]*92/);
  });

  it('prints ABS for an absent component', () => {
    expect(text).toContain('ABS');
  });

  it('embeds the fonts', () => {
    const raw = pdf.toString('latin1');
    expect(raw).toMatch(/\/FontFile2/);
    expect(raw).toMatch(/Fraunces/);
    expect(raw).toMatch(/PlusJakartaSans/);
  });

  it('omits the position when the setting hides it', async () => {
    const hidden = await renderReportCard({
      ...reportCardFixture,
      summary: { ...reportCardFixture.summary, position: null },
    });
    expect((await extract(hidden)).text).not.toContain('Position in class');
  });
});
