import { PDFParse } from 'pdf-parse';
import sharp from 'sharp';
import { type ReportCard } from '@asafa/shared';
import { buildReportCardFixture, fixtureSubjects, reportCardFixture } from './report-card.fixture';
import { cardPhoto } from '../../students/photo';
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
    expect(text).toContain("Student's Report Card");
    expect(text).toContain('First Term, 2026/2027');
    expect(text).toContain('BELLO Aisha Oluwaseun');
    expect(text).toContain('ASA/2023/0142');
    expect(text).toContain('JSS2 A');
  });

  it('shows every subject with its total, and ABS for an absent component', () => {
    for (const subject of reportCardFixture.subjects) expect(text).toContain(subject.name);
    expect(text).toMatch(/Mathematics[\s\S]*92/); // 18 + 19 + 55
    expect(text).toContain('ABS');
  });

  it('shows the summary, position, number of students, grade key, remarks and next term date', () => {
    expect(text).toMatch(/Position in class[\s\S]*4th/);
    expect(text).toMatch(/Number of students[\s\S]*31/);
    expect(text).toContain('A 80–100 Excellent');
    expect(text).toContain("Class teacher's remark");
    expect(text).toContain("Head Teacher's remark");
    expect(text).toContain('Signature: Fatimah Adewale, Class teacher');
    expect(text).toContain('Next term begins: 5 Jan 2027');
  });

  it('numbers the subjects and shows each subject position, with no remark column', () => {
    expect(text).toContain('S/N');
    expect(text).toMatch(/1\s+English Language/);
    expect(text).toContain('Position');
    expect(text).not.toContain('Remark\n');
    expect(text).not.toMatch(/Excellent\s*\n.*Very Good\s*\n/);
  });

  it('shows the affective domain out of 10 and attendance in days', () => {
    expect(text).toContain('Affective domain (out of 10)');
    for (const label of [
      'Punctuality',
      'Neatness',
      'Honesty',
      'Cooperation',
      'Attentiveness',
      'Leadership',
    ]) {
      expect(text).toContain(label);
    }
    // Scores only: the heading says out of 10.
    expect(text).not.toMatch(/\d\/10/);
    expect(text).toMatch(/Times school opened[\s\S]*62/);
    expect(text).toMatch(/Times present[\s\S]*58/);
    expect(text).toMatch(/Times absent[\s\S]*4/);
  });

  it('embeds both signature images', () => {
    const images = pdf.toString('latin1').match(/\/Subtype \/Image/g) ?? [];
    expect(images.length).toBeGreaterThanOrEqual(2);
  });

  it('still prints when a signature is missing or unreadable', async () => {
    const card = buildReportCardFixture({
      signatures: {
        classTeacher: { name: 'Fatimah Adewale', image: null },
        head: { title: 'Principal', image: 'data:image/png;base64,bm90IGFuIGltYWdl' },
      },
    });
    const result = await render(card);
    expect(result.pages).toBe(1);
    expect(result.text).toContain("Principal's remark");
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

  it('has no footer line, published or draft (Haneef, 16 Dec 2026)', async () => {
    const draft = await render({ ...reportCardFixture, status: 'DRAFT', publication: null }, true);
    for (const t of [text, draft.text]) {
      expect(t).not.toMatch(/(Published|Generated) on/);
      expect(t).not.toContain('BELLO Aisha Oluwaseun, JSS2 A, First Term');
    }
  });

  it('prints the DRAFT watermark on an unpublished card', async () => {
    const draft = await render({ ...reportCardFixture, status: 'DRAFT', publication: null }, true);
    expect(draft.text).toContain('DRAFT, NOT PUBLISHED');
  });

  it.each([10, 14, 18, 20])('fits %i subjects and every section on one page', async (count) => {
    const result = await render(buildReportCardFixture({ subjects: fixtureSubjects(count) }));
    expect(result.pages).toBe(1);
    expect(result.text).toContain('Next term begins');
  });

  describe('with the student photo (ADR-0023)', () => {
    let photo: string;

    beforeAll(async () => {
      const stored = await sharp({
        create: { width: 600, height: 800, channels: 3, background: '#6a8caf' },
      })
        .webp()
        .toBuffer();
      photo = `data:image/jpeg;base64,${(await cardPhoto(stored)).toString('base64')}`;
    });

    it('embeds the photo and keeps the student details', async () => {
      const raw = await renderReportCard({ ...reportCardFixture, photo }, published);
      expect(raw.toString('latin1')).toMatch(/\/Subtype \/Image[\s\S]*\/DCTDecode/);
      const { text: withPhoto } = await extract(raw);
      expect(withPhoto).toContain('BELLO Aisha Oluwaseun');
      expect(withPhoto).toContain('ASA/2023/0142');
      expect(withPhoto).toContain('JSS2 A');
    });

    it('draws no image without one', () => {
      expect(pdf.toString('latin1')).not.toMatch(/\/DCTDecode/);
    });

    it.each([14, 20])('still fits %i subjects and every section on one page', async (count) => {
      const result = await render(
        buildReportCardFixture({ subjects: fixtureSubjects(count), photo }),
      );
      expect(result.pages).toBe(1);
      expect(result.text).toContain('Next term begins');
    });

    it('prints without a photo when the data is not a JPEG', async () => {
      const result = await render({ ...reportCardFixture, photo: 'data:image/jpeg;base64,AAAA' });
      expect(result.pages).toBe(1);
      expect(result.text).toContain('BELLO Aisha Oluwaseun');
    });
  });

  it('shrinks the rows down to the compact size at 20 subjects', () => {
    expect(rowMetrics(20).fontSize).toBe(8.5);
  });

  it('moves the closing sections to page 2 when 20 subjects and long remarks do not fit', async () => {
    const long = 'Works hard and is well behaved, and helps others in class every day. '.repeat(7);
    const card = buildReportCardFixture({
      subjects: fixtureSubjects(20),
      comments: { classTeacher: long.trim(), head: long.trim() },
    });
    const result = await render(card);
    expect(result.pages).toBe(2);
    expect(result.pageTexts[0]).toContain(card.subjects[19]?.name);
    expect(result.pageTexts[1]).toContain('(continued)');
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
      position: 1,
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
      show: { position: false, classAverage: false, grade: false },
      summary: { ...card.summary, position: null },
      subjects: card.subjects.map((s) => ({
        ...s,
        grade: null,
        classAverage: null,
        position: null,
      })),
    });
    expect(result.text).not.toContain('Position');
    expect(result.text).not.toContain('Class avg');
    expect(result.text).not.toContain('Grade key');
    expect(result.text).toContain('Number of students');
  });

  it('marks incomplete subjects with a dash and explains it', async () => {
    const subjects = fixtureSubjects(12);
    subjects[0] = { ...subjects[0]!, exam: null, total: null, grade: null, position: null };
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
