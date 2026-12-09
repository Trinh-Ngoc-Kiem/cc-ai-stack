// A deliberately small shell reader: enough to find command names, arguments and redirect targets.

/** Splits a command line into segments of words; redirect operators become { op } entries. */
export function parseShell(source) {
  const segments = [];
  const heredocs = [];
  let words = [];
  let word = null;
  let quote = null;
  // Set when the next word is a heredoc delimiter or a here-string rather than an argument.
  let redirectData = null;

  const endWord = () => {
    if (word === null) return;
    if (redirectData === 'heredoc') heredocs.push(word);
    else if (!redirectData) words.push(word);
    redirectData = null;
    word = null;
  };
  const endSegment = () => {
    endWord();
    if (words.length) segments.push(words);
    words = [];
  };
  const add = (text) => {
    word = (word ?? '') + text;
  };

  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    const next = source[i + 1];
    if (quote) {
      if (char === quote) quote = null;
      else if (char === '\\' && quote === '"' && '"\\$`\n'.includes(next)) add(source[++i]);
      else add(char);
    } else if (char === "'" || char === '"') {
      quote = char;
      add('');
    } else if (char === '\\') {
      if (next !== '\n') add(next ?? '');
      i++;
    } else if (char === '#' && word === null) {
      while (i + 1 < source.length && source[i + 1] !== '\n') i++;
    } else if (char === ' ' || char === '\t' || char === '\r') {
      endWord();
    } else if (char === '\n') {
      endSegment();
      // Heredoc bodies are data, not commands.
      while (heredocs.length) {
        const end = heredocs.shift();
        let line;
        do {
          const stop = source.indexOf('\n', i + 1);
          line = source.slice(i + 1, stop === -1 ? source.length : stop);
          i = stop === -1 ? source.length : stop;
        } while (i < source.length && line.trim() !== end);
      }
    } else if (char === '<' && next === '<' && !/^<<-?\s*\d/.test(source.slice(i, i + 8))) {
      endWord();
      const hereString = source[i + 2] === '<';
      i += hereString || source[i + 2] === '-' ? 2 : 1;
      redirectData = hereString ? 'string' : 'heredoc';
    } else if (char === '>' || char === '<') {
      // A leading file descriptor ("2>") belongs to the operator.
      if (word !== null && /^\d+$/.test(word)) word = null;
      endWord();
      if (next === '>' || next === '|') i++;
      if (source[i + 1] === '&') {
        i++;
        while (/[\d-]/.test(source[i + 1] ?? '')) i++;
      } else words.push({ op: char });
    } else if (char === '&' && next === '>') {
      endWord();
    } else if (';|&()`'.includes(char)) {
      endSegment();
    } else {
      add(char);
    }
  }
  endSegment();
  return segments;
}

const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash']);
const WRAPPER_OPTIONS_WITH_VALUE = {
  sudo: new Set(['-u', '-g', '-h', '-p', '-C', '-U', '-r', '-t']),
  env: new Set(['-u', '-C']),
  command: new Set(),
  nohup: new Set(),
  time: new Set(),
};
const SSH_OPTIONS_WITH_VALUE = new Set([...'bcDEeFIiJLlmOoPpQRSWw'].map((c) => `-${c}`));

const baseName = (word) => word.slice(word.lastIndexOf('/') + 1);

/** Strips VAR=value prefixes and sudo/env/... wrappers; returns the command words and the assignments seen. */
function unwrap(words) {
  let rest = words;
  const env = [];
  for (;;) {
    while (rest.length && /^[A-Za-z_]\w*=/.test(rest[0])) env.push(rest[0]), (rest = rest.slice(1));
    const options = rest.length ? WRAPPER_OPTIONS_WITH_VALUE[baseName(rest[0])] : undefined;
    if (!options) return { rest, env };
    let i = 1;
    while (i < rest.length && rest[i].startsWith('-')) i += options.has(rest[i]) ? 2 : 1;
    rest = rest.slice(i);
  }
}

/**
 * Lists the simple commands of a command line, opening one level of `sh -c` and `ssh host '...'`.
 * Each item is { name, args, redirects, remote, env } where env lists the VAR=value prefixes.
 */
export function commands(source, depth = 0, remote = false) {
  const result = [];
  for (const segment of parseShell(source)) {
    const words = [];
    const redirects = [];
    for (let i = 0; i < segment.length; i++) {
      if (typeof segment[i] === 'string') words.push(segment[i]);
      else if (typeof segment[i + 1] === 'string') redirects.push(segment[++i]);
    }
    const { rest, env } = unwrap(words);
    const [first, ...args] = rest;
    const name = first === undefined ? '' : baseName(first);
    result.push({ name, args, redirects, remote, env });
    if (depth > 0) continue;
    if (SHELLS.has(name)) {
      const flag = args.findIndex((a) => /^-[a-z]*c$/.test(a));
      if (flag !== -1 && args[flag + 1]) result.push(...commands(args[flag + 1], 1, remote));
    } else if (name === 'ssh') {
      let i = 0;
      while (i < args.length && args[i].startsWith('-')) i += SSH_OPTIONS_WITH_VALUE.has(args[i]) ? 2 : 1;
      const script = args.slice(i + 1).join(' ');
      if (script) result.push(...commands(script, 1, true));
    }
  }
  return result;
}
