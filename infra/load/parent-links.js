// BE-9.4 load check: 50 parents opening their results link at the same moment, for a minute.
// Run inside the compose network (see README.md): it talks to the web app directly, so Nginx's
// per-IP limits do not turn the test into a rate-limit test. Each virtual parent has its own IP.
import { check } from 'k6';
import http from 'k6/http';

const tokens = (__ENV.TOKENS || '').split(',').filter(Boolean);
if (tokens.length === 0)
  throw new Error('Set TOKENS to a comma-separated list of parent link tokens.');
const base = __ENV.BASE_URL || 'http://web:3000';

export const options = {
  scenarios: {
    parents: {
      executor: 'constant-vus',
      vus: Number(__ENV.VUS || 50),
      duration: __ENV.DURATION || '1m',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:/r/[token]}': ['p(95)<800'],
  },
};

export default function () {
  const token = tokens[(__VU + __ITER) % tokens.length];
  const res = http.get(`${base}/r/${token}`, {
    headers: { 'X-Forwarded-For': `10.50.${__VU}.${__ITER % 250}` },
    tags: { name: '/r/[token]' },
  });
  check(res, {
    'results page': (r) => r.status === 200 && r.body.includes('Report card'),
  });
}
