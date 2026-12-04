import type { ImportBatch, ImportBatchDetail, ImportRow } from '@asafa/shared';

/** Test data for the import wizard (made-up people). */

export const BATCH_ID = '5b7c1f0e-3a1d-4c55-9a43-2f6d0e7b8c01';
export const ADMIN = { id: '5b7c1f0e-3a1d-4c55-9a43-2f6d0e7b8c02', displayName: 'Fatima Lawal' };
export const OTHER_ADMIN = {
  id: '5b7c1f0e-3a1d-4c55-9a43-2f6d0e7b8c03',
  displayName: 'Musa Abdullahi',
};

export function stagedBatch(overrides: Partial<ImportBatch> = {}): ImportBatch {
  return {
    id: BATCH_ID,
    type: 'STUDENTS',
    status: 'STAGED',
    fileName: 'JSS1 list.xlsx',
    sheetName: 'Students',
    summary: { total: 6, valid: 3, invalid: 2, duplicates: 1, updates: 0, creates: 3 },
    createdAt: '2026-12-04T09:00:00.000Z',
    createdBy: ADMIN,
    expiresAt: '2026-12-05T09:00:00.000Z',
    committedAt: null,
    committedBy: null,
    commitMode: null,
    commitResult: null,
    credentialsAvailableUntil: null,
    credentialsDownloadedAt: null,
    credentialsDownloadedBy: null,
    ...overrides,
  };
}

export function committedBatch(overrides: Partial<ImportBatch> = {}): ImportBatch {
  return stagedBatch({
    status: 'COMMITTED',
    committedAt: '2026-12-04T09:30:00.000Z',
    committedBy: ADMIN,
    commitMode: 'create-only',
    commitResult: {
      created: 3,
      updated: 0,
      skipped: 3,
      credentialsAvailableUntil: '2026-12-04T10:30:00.000Z',
    },
    credentialsAvailableUntil: '2026-12-04T10:30:00.000Z',
    ...overrides,
  });
}

export const ROWS: ImportRow[] = [
  {
    rowNumber: 2,
    status: 'valid',
    errors: [],
    warnings: [],
    cells: {
      'First name': 'Aisha',
      'Last name': 'Bello',
      'Admission Number': 'ASA/2026/101',
      Class: 'JSS1',
    },
    outcome: null,
  },
  {
    rowNumber: 3,
    status: 'invalid',
    errors: [
      { column: 'Parent phone', message: 'Not a valid Nigerian mobile number.' },
      { column: 'Class', message: 'No class called "JSS 9".' },
    ],
    warnings: [],
    cells: {
      'First name': 'Tunde',
      'Last name': 'Adeyemi',
      'Admission Number': 'ASA/2026/102',
      Class: 'JSS 9',
    },
    outcome: null,
  },
];

export function detail(batch: ImportBatch, rows: ImportRow[] = ROWS): ImportBatchDetail {
  return { ...batch, rows: { items: rows, page: 1, pageSize: 25, total: rows.length } };
}
