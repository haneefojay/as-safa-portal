import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { reportCardFixture } from '../modules/report-cards/render/report-card.fixture';
import { renderReportCard } from '../modules/report-cards/render/report-card.renderer';

/** BE-0.5: `pnpm --filter @asafa/api pdf:spike` writes apps/api/tmp/report-card-spike.pdf. */
async function main(): Promise<void> {
  const started = performance.now();
  const pdf = await renderReportCard(reportCardFixture, { logo: null, watermark: false });
  const ms = Math.round(performance.now() - started);
  const dir = join(__dirname, '..', '..', 'tmp');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'report-card-spike.pdf');
  writeFileSync(file, pdf);
  process.stdout.write(`Wrote ${file} (${pdf.length} bytes, rendered in ${ms} ms)\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`PDF spike failed: ${String(error)}\n`);
  process.exit(1);
});
