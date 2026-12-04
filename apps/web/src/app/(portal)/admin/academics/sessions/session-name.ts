import { isValidSessionName } from '@asafa/shared';

/**
 * The school year after the latest session ("2026/2027" → "2027/2028"); with no session yet, the
 * year starting this calendar year. Only a prefill: the Admin can change it.
 */
export function nextSessionName(latestName: string | undefined, today = new Date()): string {
  if (latestName && isValidSessionName(latestName)) {
    const end = Number(latestName.slice(5, 9));
    return `${end}/${end + 1}`;
  }
  const year = today.getFullYear();
  return `${year}/${year + 1}`;
}
