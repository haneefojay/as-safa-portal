// BE-9.4 load check: 20 teachers saving score sheets as they type (FE-4.1 autosaves each change),
// for a minute. Run inside the compose network against the API (see README.md).
import { check, sleep } from 'k6';
import http from 'k6/http';

const base = __ENV.BASE_URL || 'http://api:4000';
const teachers = (__ENV.TEACHERS || '').split(',').filter(Boolean);
const password = __ENV.TEACHER_PASSWORD;
if (teachers.length === 0 || !password) {
  throw new Error('Set TEACHERS (comma-separated login IDs) and TEACHER_PASSWORD.');
}
const json = { 'Content-Type': 'application/json', 'X-Requested-With': 'asafa-web' };

export const options = {
  scenarios: {
    teachers: {
      executor: 'constant-vus',
      vus: Number(__ENV.VUS || 20),
      duration: __ENV.DURATION || '1m',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:save}': ['p(95)<800'],
    'http_req_duration{name:sheet}': ['p(95)<800'],
  },
};

// Per virtual teacher: logged in once, then saves one score at a time on their own sheet.
// The session cookie is Secure in production, so over plain HTTP inside the compose network k6
// would not send it back by itself: it goes in the headers explicitly.
let sheet = null;

function headers(extra) {
  return { ...json, Cookie: `asafa_sid=${sheet.sid}`, 'X-Forwarded-For': sheet.ip, ...extra };
}

function sheetUrl(q) {
  return `${base}/api/v1/score-sheets?classId=${q.classId}&subjectId=${q.subjectId}&termId=${q.termId}`;
}

function start() {
  const loginId = teachers[(__VU - 1) % teachers.length];
  const ip = `10.20.0.${__VU}`;
  const login = http.post(`${base}/api/v1/auth/login`, JSON.stringify({ loginId, password }), {
    headers: { ...json, 'X-Forwarded-For': ip },
    tags: { name: 'login' },
  });
  check(login, { 'logged in': (r) => r.status === 200 });
  sheet = { sid: login.cookies.asafa_sid[0].value, ip, query: null, rows: [] };
  const assignments = http
    .get(`${base}/api/v1/me/assignments`, { headers: headers(), tags: { name: 'assignments' } })
    .json();
  // A sheet the teacher can still edit (published classes are locked), starting at a different
  // one for each virtual teacher.
  const items = assignments.items;
  for (let i = 0; i < items.length; i += 1) {
    const pick = items[(__VU + i) % items.length];
    const query = {
      classId: pick.classId,
      subjectId: pick.subjectId,
      termId: assignments.activeTerm.id,
    };
    const res = http.get(sheetUrl(query), { headers: headers(), tags: { name: 'sheet' } });
    if (res.status === 200 && res.json().canEdit && res.json().rows.length > 0) {
      sheet.query = query;
      sheet.rows = res.json().rows;
      return;
    }
  }
  throw new Error(`${loginId} has no editable score sheet`);
}

function load() {
  const res = http.get(sheetUrl(sheet.query), { headers: headers(), tags: { name: 'sheet' } });
  check(res, { 'sheet loads': (r) => r.status === 200 });
  sheet.rows = res.json().rows;
}

// With fewer accounts than virtual teachers, those sharing an account take turns by row, as two
// people on one sheet would; otherwise the API rightly answers 409 STALE_ROW to the second save.
const vus = Number(__ENV.VUS || 20);
const slots = Math.ceil(vus / teachers.length);

export default function () {
  if (!sheet) start();
  const slot = Math.floor((__VU - 1) / teachers.length);
  const mine = sheet.rows.map((_, i) => i).filter((i) => i % slots === slot);
  const index = mine[__ITER % mine.length];
  const row = sheet.rows[index];
  const body = {
    ...sheet.query,
    rows: [
      {
        enrollmentId: row.enrollmentId,
        updatedAt: row.updatedAt,
        test1: (__ITER % 20) + 1,
        test2: row.test2Absent ? null : (row.test2 ?? 15),
        exam: row.examAbsent ? null : (row.exam ?? 40),
        test1Absent: false,
        test2Absent: row.test2Absent ?? false,
        examAbsent: row.examAbsent ?? false,
      },
    ],
  };
  const res = http.put(`${base}/api/v1/score-sheets`, JSON.stringify(body), {
    headers: headers(),
    tags: { name: 'save' },
  });
  check(res, { saved: (r) => r.status === 200 });
  if (res.status === 200) {
    const saved = res.json().rows[0];
    sheet.rows[index] = { ...row, ...saved };
  } else if (res.status === 409) {
    load(); // someone else changed the row: reload, as the screen does
  }
  sleep(1 + Math.random()); // a teacher types the next score
}
