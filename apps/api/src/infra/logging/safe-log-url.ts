/**
 * URLs with a secret in the path, as logged: parent results tokens (ADR-0014) and the SMS
 * delivery webhook secret (BE-6.1). The rest of the path stays readable.
 */
const SECRET_PATH_SEGMENTS: [RegExp, string][] = [
  [/(\/public\/results\/)[^/?#]+/g, '$1[redacted]'],
  [/(\/public\/sms\/delivery\/[^/?#]+\/)[^/?#]+/g, '$1[redacted]'],
  [/(\/r\/)[^/?#]+/g, '$1[redacted]'],
];

export function safeLogUrl(url: unknown): unknown {
  if (typeof url !== 'string') return url;
  return SECRET_PATH_SEGMENTS.reduce(
    (out, [pattern, replacement]) => out.replace(pattern, replacement),
    url,
  );
}
