// The block this tool owns inside a file that belongs to the user.
export type BlockStyle = 'html' | 'hash';

const MARKERS: Record<BlockStyle, [string, string]> = {
  html: ['<!-- cc-ai-stack:begin -->', '<!-- cc-ai-stack:end -->'],
  hash: ['# cc-ai-stack:begin', '# cc-ai-stack:end'],
};

// Start and end offsets of the block, markers included, without the final line break.
function locate(text: string, style: BlockStyle): [number, number] | undefined {
  const [begin, end] = MARKERS[style];
  const offsets = (marker: string) =>
    [...text.matchAll(new RegExp(`^\uFEFF?${marker}[ \\t]*(?=\\r?$)`, 'gm'))].map((m) => [m.index, m.index + m[0].length] as const);
  const starts = offsets(begin);
  const ends = offsets(end);
  if (!starts.length && !ends.length) return undefined;
  if (starts.length !== 1 || ends.length !== 1 || ends[0]![0] < starts[0]![1]) {
    throw new Error(`Broken cc-ai-stack markers: expected exactly one "${begin}" followed by one "${end}"`);
  }
  return [starts[0]![0], ends[0]![1]];
}

export function findBlock(text: string, style: BlockStyle): string | undefined {
  const span = locate(text, style);
  return span && text.slice(...span);
}

/** Replaces the block, or appends it after one blank line. */
export function upsertBlock(text: string, body: string, style: BlockStyle): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const [begin, end] = MARKERS[style];
  const block = [begin, ...body.trim().split(/\r?\n/), end].join(eol);
  const span = locate(text, style);
  if (span) return text.slice(0, span[0]) + block + text.slice(span[1]);
  if (!text) return block + eol;
  // Without a final line break none is added, so removal can restore the file exactly.
  return text.endsWith('\n') ? text + eol + block + eol : text + eol + eol + block;
}

export function removeBlock(text: string, style: BlockStyle): string {
  const span = locate(text, style);
  if (!span) return text;
  let before = text.slice(0, span[0]);
  let after = text.slice(span[1]);
  const blank = /(\r?\n)$/;
  if (after) {
    after = after.replace(/^\r?\n/, '');
    if (/\n\r?\n$/.test(before)) before = before.replace(blank, '');
  } else {
    before = before.replace(blank, '').replace(blank, '');
  }
  return before + after;
}
