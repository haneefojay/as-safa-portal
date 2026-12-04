import type { Metadata } from 'next';
import { Figtree, Geist, Instrument_Sans, Plus_Jakarta_Sans } from 'next/font/google';

export const metadata: Metadata = { title: 'Fonts' };

// Candidates for the one UI family (design round 3). The chosen one goes in app/layout.tsx.
const geist = Geist({ subsets: ['latin'], weight: ['400', '600', '700'], display: 'swap' });
const instrument = Instrument_Sans({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  display: 'swap',
});
const figtree = Figtree({ subsets: ['latin'], weight: ['400', '600', '700'], display: 'swap' });
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  display: 'swap',
});

const candidates = [
  { name: 'A. Geist (in use)', font: geist },
  { name: 'B. Instrument Sans', font: instrument },
  { name: 'C. Figtree', font: figtree },
  { name: 'D. Plus Jakarta Sans (round 1 and 2)', font: jakarta },
];

const rows = [
  ['Bello, Aisha', 'ASA/2026/0142', '17', '18', '52', '87'],
  ['Okafor, Chinedu', 'ASA/2026/0151', '14', '12', '41', '67'],
  ['Adeyemi, Tolulope', 'ASA/2025/0098', '19', '20', '58', '97'],
];

export default function FontsPage() {
  return (
    <main id="main" className="mx-auto grid max-w-[var(--content-max)] gap-6 px-4 py-8 lg:px-8">
      <h1 className="text-h1">Font comparison</h1>
      <div className="grid gap-6 lg:grid-cols-2">
        {candidates.map(({ name, font }) => (
          <section
            key={name}
            aria-label={name}
            className={`${font.className} grid gap-4 rounded-lg border border-line bg-paper p-5 shadow-1`}
          >
            <p className="text-micro tracking-[0.06em] text-ink-600 uppercase">{name}</p>
            <div>
              <p className="text-[2rem] leading-tight font-bold tracking-[-0.02em] text-ink-900">
                Welcome back
              </p>
              <p className="mt-1 text-body text-ink-600">
                Log in with the Login ID and password the school gave you.
              </p>
            </div>
            <p className="text-h2 text-ink-900">JSS2 A, Basic Science</p>
            <table className="w-full text-small">
              <thead>
                <tr className="text-left text-ink-600">
                  <th className="py-1 font-semibold">Student</th>
                  <th className="py-1 font-semibold">Admission No.</th>
                  <th className="py-1 text-right font-semibold">T1</th>
                  <th className="py-1 text-right font-semibold">T2</th>
                  <th className="py-1 text-right font-semibold">Exam</th>
                  <th className="py-1 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([student, admission, ...scores]) => (
                  <tr key={admission} className="border-t border-line">
                    <td className="py-1.5 font-semibold text-ink-900">{student}</td>
                    <td className="py-1.5 text-ink-600">{admission}</td>
                    {scores.map((score, index) => (
                      <td key={index} className="py-1.5 text-right">
                        {score}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </main>
  );
}
