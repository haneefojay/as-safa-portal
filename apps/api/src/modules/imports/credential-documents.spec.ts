import ExcelJS from 'exceljs';
import { PDFParse } from 'pdf-parse';
import {
  buildCredentialSlips,
  buildCredentialsWorkbook,
  SLIPS_PER_PAGE,
  sortCredentials,
} from './credential-documents';
import { type IssuedCredential } from './import.types';

const context = { schoolName: 'As-Safa Academy', portalHost: 'portal.example.test' };
const make = (n: number): IssuedCredential[] =>
  Array.from({ length: n }, (_, i) => ({
    name: `Pupil Number${i}`,
    className: i % 2 ? 'JSS1 A' : 'Primary 3',
    loginId: `ADM-${1000 + i}`,
    password: `pw${String(1000 + i)}`,
  }));

async function extract(pdf: Buffer): Promise<{ text: string; pages: number }> {
  const parser = new PDFParse({ data: new Uint8Array(pdf) });
  try {
    const result = await parser.getText();
    return { text: result.text, pages: result.total };
  } finally {
    await parser.destroy();
  }
}

describe('credential documents', () => {
  it('prints 10 slips per A4 page with name, class, Login ID and password', async () => {
    const pdf = await buildCredentialSlips(make(25), context);
    const { text, pages } = await extract(pdf);
    expect(SLIPS_PER_PAGE).toBe(10);
    expect(pages).toBe(3);
    expect(pdf.toString('latin1')).toMatch(/\/MediaBox \[0 0 595\.28 841\.89\]/);
    // The password is printed letter-spaced for reading aloud; extraction sees "p w 1 0 0 0".
    const compact = text.replace(/ /g, '');
    for (const c of make(25)) {
      expect(text).toContain(c.loginId);
      expect(compact).toContain(c.password);
    }
    expect(text).toContain('Pupil Number0');
    expect(text).toContain('portal.example.test');
  });

  it('fills exactly one page with 10 slips', async () => {
    expect((await extract(await buildCredentialSlips(make(10), context))).pages).toBe(1);
  });

  it('lists logins in Excel sorted by class, then name', async () => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load((await buildCredentialsWorkbook(make(4))) as unknown as ArrayBuffer);
    const sheet = workbook.getWorksheet('Logins')!;
    expect((sheet.getRow(1).values as unknown[]).slice(1)).toEqual([
      'Name',
      'Class',
      'Login ID',
      'Temporary password',
    ]);
    expect(sheet.actualRowCount).toBe(5);
    expect(sortCredentials(make(4)).map((c) => c.className)).toEqual([
      'JSS1 A',
      'JSS1 A',
      'Primary 3',
      'Primary 3',
    ]);
  });
});
