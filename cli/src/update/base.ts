// The base of a three-way merge is the content this tool wrote. managed.json holds its hash, and the
// content itself is in the git history of the project, as long as it was committed once.
import { execa } from 'execa';
import { hashOf } from '../fs/writer';
import { git } from '../git/git';

/** The committed content of `path` whose hash is `hash`, or undefined. */
export async function findBase(root: string, path: string, hash: string): Promise<Buffer | undefined> {
  // Fails outside a repository and before the first commit; both mean there is no base.
  const log = await git(root, '--literal-pathspecs', 'log', '--format=%H', '--', path);
  if (log.exitCode !== 0) return undefined;

  for (const commit of String(log.stdout).split('\n').filter(Boolean)) {
    // cat-file gives the stored bytes: no filter of the repository runs. "./" is relative to the project.
    const blob = await execa('git', ['cat-file', 'blob', `${commit}:./${path}`], {
      cwd: root,
      reject: false,
      encoding: 'buffer',
      stripFinalNewline: false,
    });
    // A commit that deleted the file has no blob.
    if (blob.exitCode !== 0) continue;
    const content = Buffer.from(blob.stdout);
    if (hashOf(content) === hash) return content;
  }
  return undefined;
}
