import { PDFParse } from 'pdf-parse';
import { type ReportCard } from '@asafa/shared';
import { buildReportCardFixture, fixtureSubjects, reportCardFixture } from './report-card.fixture';
import { renderReportCard, renderReportCards, rowMetrics } from './report-card.renderer';

async function extract(pdf: Buffer): Promise<{ text: string; pages: number; pageTexts: string[] }> {
  const parser = new PDFParse({ data: new Uint8Array(pdf) });
  try {
    const result = await parser.getText();
    return { text: result.text, pages: result.total, pageTexts: result.pages.map((p) => p.text) };
  } finally {
    await parser.destroy();
  }
}

const published = { logo: null, watermark: false };

async function render(card: ReportCard, watermark = false) {
  return extract(await renderReportCard(card, { logo: null, watermark }));
}

describe('renderReportCard', () => {
  let pdf: Buffer;
  let text: string;
  let pages: number;

  beforeAll(async () => {
    pdf = await renderReportCard(reportCardFixture, published);
    ({ text, pages } = await extract(pdf));
  });

  it('produces one A4 portrait page for 12 subjects', () => {
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pages).toBe(1);
    expect(pdf.toString('latin1')).toMatch(/\/MediaBox \[0 0 595\.28 841\.89\]/);
  });

  it('shows the title, the student with the surname first in capitals, and the class', () => {
    expect(text).toContain('Report Card: First Term, 2026/2027');
    expect(text).toContain('BELLO Aisha Oluwaseun');
    expect(text).toContain('ASA/2023/0142');
    expect(text).toContain('JSS2 A');
  });

  it('shows every subject with its total, and ABS for an absent component', () => {
    for (const subject of reportCardFixture.subjects) expect(text).toContain(subject.name);
    expect(text).toMatch(/Mathematics[\s\S]*92/); // 18 + 19 + 55
    expect(text).toContain('ABS');
  });

  it('shows the summary, position, grade key, comments and next term date', () => {
    expect(text).toContain('4th of 31');
    expect(text).toContain('A 70–100 Excellent');
    expect(text).toContain("Class teacher's comment");
    expect(text).toContain("Principal's comment");
    expect(text).toContain('Next term begins: 5 Jan 2027');
  });

  it('embeds Geist', () => {
    const raw = pdf.toString('latin1');
    expect(raw).toMatch(/\/FontFile2/);
    expect(raw).toMatch(/Geist/);
    expect(raw).not.toMatch(/Fraunces|PlusJakarta/);
  });

  it('has no watermark when published', () => {
    expect(text).not.toContain('DRAFT, NOT PUBLISHED');
  });

  it('prints the DRAFT watermark on an unpublished card', async () => {
    const draft = await render({ ...reportCardFixture, status: 'DRAFT', publication: null }, true);
    expect(draft.text).toContain('DRAFT, NOT PUBLISHED');
  });

  it('fits 20 subjects on one page', async () => {
    const result = await render(buildReportCardFixture({ subjects: fixtureSubjects(20) }));
    expect(result.pages).toBe(1);
    expect(rowMetrics(20).fontSize).toBe(9);
  });

  it('continues 22 subjects on page 2 with the header repeated', async () => {
    const card = buildReportCardFixture({ subjects: fixtureSubjects(22) });
    const result = await render(card, true);
    expect(result.pages).toBe(2);
    const second = result.pageTexts[1] ?? '';
    expect(second).toContain('(continued)');
    expect(second).toContain('BELLO Aisha Oluwaseun');
    expect(second).toContain('Subject');
    expect(second).toContain(card.subjects[21]?.name);
    expect(second).toContain('DRAFT, NOT PUBLISHED');
  });

  it('prints an all-ABS card with zero totals', async () => {
    const subjects = fixtureSubjects(12).map((s) => ({
      ...s,
      test1: 'ABS' as const,
      test2: 'ABS' as const,
      exam: 'ABS' as const,
      total: 0,
      grade: 'F',
      remark: 'Fail',
    }));
    const card = buildReportCardFixture({ subjects });
    const result = await render({
      ...card,
      summary: { ...card.summary, totalObtained: 0, average: 0 },
    });
    expect(result.pages).toBe(1);
    expect(result.text.match(/ABS/g)?.length).toBeGreaterThanOrEqual(36);
    expect(result.text).toContain('0 / 1200');
  });

  it('keeps a very long name on one page', async () => {
    const result = await render(
      buildReportCardFixture({
        student: {
          ...reportCardFixture.student,
          surname: 'Oluwadamilare-Adebayo-Ogunleye',
          otherNames: 'Abdulrahman Oluwaseyifunmi Mojisola Temitope',
        },
      }),
    );
    expect(result.pages).toBe(1);
    expect(result.text).toContain('OLUWADAMILARE-ADEBAYO-OGUNLEYE');
  });

  it('omits the position, class average and grades when the settings hide them', async () => {
    const card = buildReportCardFixture();
    const result = await render({
      ...card,
      show: { position: false, classAverage: false, grade: false, principalComment: false },
      summary: { ...card.summary, position: null },
      subjects: card.subjects.map((s) => ({ ...s, grade: null, remark: null, classAverage: null })),
      comments: { ...card.comments, principal: null },
    });
    expect(result.text).not.toContain('Position in class');
    expect(result.text).not.toContain('Class avg');
    expect(result.text).not.toContain('Grade key');
    expect(result.text).not.toContain("Principal's comment");
  });

  it('marks incomplete subjects with a dash and explains it', async () => {
    const subjects = fixtureSubjects(12);
    subjects[0] = { ...subjects[0]!, exam: null, total: null, grade: null, remark: null };
    const card = buildReportCardFixture({ subjects });
    const result = await render({ ...card, summary: { ...card.summary, complete: false } });
    expect(result.text).toContain('were not complete');
  });

  it('starts each student on a fresh page in the whole-class document', async () => {
    const cards = ['Bello', 'Okafor', 'Adeyemi'].map((surname) => ({
      card: buildReportCardFixture({ student: { ...reportCardFixture.student, surname } }),
      watermark: false,
    }));
    const progress: number[] = [];
    const result = await extract(
      await renderReportCards(cards, null, 'JSS2 A', (done) => progress.push(done)),
    );
    expect(result.pages).toBe(3);
    expect(result.pageTexts[2]).toContain('ADEYEMI');
    expect(progress).toEqual([1, 2, 3]);
  });
});
