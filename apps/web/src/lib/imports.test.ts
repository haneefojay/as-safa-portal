import { describe, expect, it } from 'vitest';
import {
  checkImportFile,
  commitCount,
  credentialsState,
  formatRowError,
  importTypeFromParam,
  rowName,
} from './imports';

const MB = 1024 * 1024;
const summary = { total: 10, valid: 7, invalid: 2, duplicates: 1, updates: 2, creates: 5 };

describe('commitCount', () => {
  it('counts only new rows in create-only mode, and updates too in create-and-update', () => {
    expect(commitCount(summary, 'create-only')).toBe(5);
    expect(commitCount(summary, 'create-and-update')).toBe(7);
  });
});

describe('credentialsState', () => {
  const now = new Date('2026-12-04T10:00:00Z');
  const base = {
    status: 'COMMITTED' as const,
    commitResult: { created: 3, updated: 0, skipped: 0, credentialsAvailableUntil: null },
    credentialsAvailableUntil: '2026-12-04T10:30:00Z',
    credentialsDownloadedAt: null,
  };

  it('is available within the hour and before anyone downloads', () => {
    expect(credentialsState(base, now)).toBe('available');
  });

  it('is downloaded once someone has, even within the hour', () => {
    expect(
      credentialsState({ ...base, credentialsDownloadedAt: '2026-12-04T09:50:00Z' }, now),
    ).toBe('downloaded');
  });

  it('expires when the hour has passed', () => {
    expect(credentialsState(base, new Date('2026-12-04T10:30:00Z'))).toBe('expired');
  });

  it('is none before commit, or when the import created no logins', () => {
    expect(credentialsState({ ...base, status: 'STAGED' }, now)).toBe('none');
    expect(credentialsState({ ...base, credentialsAvailableUntil: null }, now)).toBe('none');
  });
});

describe('checkImportFile', () => {
  const file = (name: string, size = 20_000) => ({ name, size });

  it('accepts an .xlsx up to 5 MB, whatever the case of the extension', () => {
    expect(checkImportFile(file('JSS1 list.xlsx'))).toBeNull();
    expect(checkImportFile(file('PUPILS.XLSX', 5 * MB))).toBeNull();
  });

  it('explains how to save an old .xls or a .csv as .xlsx', () => {
    expect(checkImportFile(file('pupils.xls'))).toMatch(/Save As, Excel Workbook \(\.xlsx\)/);
    expect(checkImportFile(file('pupils.csv'))).toMatch(/not an \.xlsx file/);
  });

  it('rejects other files, empty files and files over 5 MB', () => {
    expect(checkImportFile(file('pupils.pdf'))).toMatch(/Choose an Excel workbook/);
    expect(checkImportFile(file('pupils.xlsx', 0))).toMatch(/empty/);
    expect(checkImportFile(file('pupils.xlsx', 6 * MB))).toBe(
      'That file is 6.0 MB. The limit is 5 MB: remove pictures or extra sheets, or split it into two files.',
    );
  });
});

describe('row wording', () => {
  it('names the column in each error', () => {
    expect(
      formatRowError({ column: 'Parent phone', message: 'Not a valid Nigerian mobile number.' }),
    ).toBe('Parent phone: Not a valid Nigerian mobile number.');
    expect(formatRowError({ column: null, message: 'The row is empty.' })).toBe(
      'The row is empty.',
    );
  });

  it('shows names surname first, as in lists', () => {
    expect(rowName({ cells: { 'First name': 'Aisha', 'Last name': 'Bello' } })).toBe(
      'Bello, Aisha',
    );
    expect(rowName({ cells: { 'First name': 'Aisha', 'Last name': '' } })).toBe('Aisha');
    expect(rowName({ cells: {} })).toBe('');
  });

  it('reads ?type= strictly', () => {
    expect(importTypeFromParam('students')).toBe('STUDENTS');
    expect(importTypeFromParam('teachers')).toBe('TEACHERS');
    expect(importTypeFromParam('STUDENTS')).toBeNull();
    expect(importTypeFromParam(['students'])).toBeNull();
    expect(importTypeFromParam(undefined)).toBeNull();
  });
});
