# Load checks (BE-9.4)

Two [k6](https://k6.io) scripts, run from the `grafana/k6:2.4.0` image (nothing to install on the server, no npm dependency). Both run **inside the compose network** and talk to the web app and the API directly. Nginx's per-IP limits (`limit_req`) would otherwise answer most requests from one test machine with 429, which tests the limits rather than the app. Each virtual user sends its own client IP in `X-Forwarded-For`, so the app's own per-IP limits see 50 parents, not one.

Target (BE-9.4): on the school's VPS size, **p95 under 800 ms** and under 1% errors for:

| Script | What it does |
|---|---|
| `parent-links.js` | 50 parents opening their results link at once, continuously for 1 minute (no pause between requests: harsher than real use) |
| `score-entry.js` | 20 teachers on their own score sheets, each saving one score every 1 to 2 seconds (autosave) for 1 minute |

## Running (staging, with seed data)

```bash
cd ~/as-safa-portal
# Parent links are stored as hashes, so make fresh ones for published classes (staging only):
TOKENS=$(ALLOW_LOAD_TEST_LINKS=yes infra/load/make-parent-tokens.sh)

docker run --rm --network asafa_default -v "$PWD/infra/load:/scripts:ro" \
  -e TOKENS="$TOKENS" grafana/k6:2.4.0 run /scripts/parent-links.js

# Seeded teachers ASA-T001 to ASA-T012 share the seed password (SEED_SUPERADMIN_PASSWORD).
docker run --rm --network asafa_default -v "$PWD/infra/load:/scripts:ro" \
  -e TEACHERS="$(seq -f 'ASA-T%03g' 1 12 | paste -sd,)" -e TEACHER_PASSWORD='<seed password>' \
  grafana/k6:2.4.0 run /scripts/score-entry.js
```

At least one class must be published (the parent page needs it) and at least one sheet per teacher must still be open (not published). Run both at the same time for the combined check: start one in the background (`&`). Options: `VUS`, `DURATION` (e.g. `-e DURATION=3m`), `BASE_URL`.

Never run `make-parent-tokens.sh` on the live server: it creates working links to children's results.

## Results

| Date | Where | Parent page p95 | Score sheet load p95 | Save p95 | Errors | Note |
|---|---|---|---|---|---|---|
| 15 Dec 2026 | Local Docker host, 4 CPUs, production compose (memory limits as on the server), seed data | 664 ms alone; 770 ms with teachers | 273 ms alone; 504 ms with parents | 32 ms alone; 85 ms with parents | 0% | Baseline, **not** the VPS. The parent page is the heaviest route (server render plus API call); check it first on the 2 vCPU server. Peak memory: web 296 MB of 512, API 248 of 512. |
| _server day_ | School VPS (2 vCPU, 4 GB) | | | | | BE-9.4 sign-off row |
