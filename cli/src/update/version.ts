/** Semantic version order, enough for the versions of this tool: a prerelease comes before its release. */
export function compareVersions(a: string, b: string): number {
  const parse = (version: string) => {
    const [core, ...pre] = version.split('-');
    return { core: core!.split('.').map(Number), pre: pre.join('-') };
  };
  const [left, right] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) {
    const difference = (left.core[i] ?? 0) - (right.core[i] ?? 0);
    if (difference) return difference;
  }
  if (!left.pre || !right.pre) return Number(!left.pre) - Number(!right.pre);
  return left.pre.localeCompare(right.pre, 'en', { numeric: true });
}
