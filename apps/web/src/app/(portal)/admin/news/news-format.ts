/**
 * Markdown toolbar for the news editor (FE-8.3). Pure functions over the textarea's value and
 * selection, so they are tested without a browser. Each returns the new value and the selection
 * to restore (the inserted placeholder is selected, ready to type over).
 */

export type FormatAction = 'bold' | 'italic' | 'heading' | 'list' | 'link';

export type Edit = { value: string; selectionStart: number; selectionEnd: number };

const PLACEHOLDER: Record<'bold' | 'italic' | 'link', string> = {
  bold: 'bold text',
  italic: 'italic text',
  link: 'link text',
};

function wrap(
  value: string,
  start: number,
  end: number,
  marker: string,
  placeholder: string,
): Edit {
  const selected = value.slice(start, end) || placeholder;
  const next = `${value.slice(0, start)}${marker}${selected}${marker}${value.slice(end)}`;
  return {
    value: next,
    selectionStart: start + marker.length,
    selectionEnd: start + marker.length + selected.length,
  };
}

/** Start of the line that holds `index`. */
function lineStart(value: string, index: number): number {
  return value.lastIndexOf('\n', index - 1) + 1;
}

/** Adds `prefix` to every line touched by the selection; removes it if every line has it. */
function prefixLines(value: string, start: number, end: number, prefix: string): Edit {
  const from = lineStart(value, start);
  const lineEnd = value.indexOf('\n', end === start ? end : end - 1);
  const to = lineEnd === -1 ? value.length : lineEnd;
  const lines = value.slice(from, to).split('\n');
  const remove = lines.every((line) => line.startsWith(prefix));
  const changed = lines
    .map((line) => (remove ? line.slice(prefix.length) : `${prefix}${line}`))
    .join('\n');
  const next = `${value.slice(0, from)}${changed}${value.slice(to)}`;
  return { value: next, selectionStart: from, selectionEnd: from + changed.length };
}

export function applyFormat(value: string, start: number, end: number, action: FormatAction): Edit {
  switch (action) {
    case 'bold':
      return wrap(value, start, end, '**', PLACEHOLDER.bold);
    case 'italic':
      return wrap(value, start, end, '_', PLACEHOLDER.italic);
    case 'heading':
      return prefixLines(value, start, end, '## ');
    case 'list':
      return prefixLines(value, start, end, '- ');
    case 'link': {
      const text = value.slice(start, end) || PLACEHOLDER.link;
      const url = 'https://';
      const inserted = `[${text}](${url})`;
      const next = `${value.slice(0, start)}${inserted}${value.slice(end)}`;
      // Select the address, the part that still needs typing.
      const urlStart = start + text.length + 3;
      return { value: next, selectionStart: urlStart, selectionEnd: urlStart + url.length };
    }
  }
}

/** An uploaded image on its own line at the cursor: `![alt](url)`. */
export function insertImage(value: string, position: number, url: string, alt: string): Edit {
  const before = value.slice(0, position);
  const after = value.slice(position);
  const lead =
    before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const trail =
    after === '' || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const markdown = `![${alt.replace(/[[\]]/g, '')}](${url})`;
  const next = `${before}${lead}${markdown}${trail}${after}`;
  const cursor = before.length + lead.length + markdown.length;
  return { value: next, selectionStart: cursor, selectionEnd: cursor };
}
