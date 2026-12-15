/** The two GitHub calls the webhook needs: read a file, write it back. */

export interface RepoRef {
  token: string;
  /** owner/name */
  repo: string;
  branch: string;
}

const api = (ref: RepoRef, path: string) =>
  `https://api.github.com/repos/${ref.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;

const headers = (ref: RepoRef) => ({
  authorization: `Bearer ${ref.token}`,
  accept: 'application/vnd.github+json',
  'x-github-api-version': '2022-11-28',
  'user-agent': 'bolder-site',
});

const fromBase64 = (b64: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

const toBase64 = (text: string) => {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
};

export async function readFile(ref: RepoRef, path: string): Promise<{ text: string; sha: string }> {
  const res = await fetch(`${api(ref, path)}?ref=${encodeURIComponent(ref.branch)}`, { headers: headers(ref) });
  if (!res.ok) throw new Error(`GitHub read ${path}: ${res.status}`);
  const body = (await res.json()) as { content: string; sha: string };
  return { text: fromBase64(body.content), sha: body.sha };
}

/** Commits the file, and says which commit that was and when GitHub made it. */
export async function writeFile(
  ref: RepoRef,
  path: string,
  text: string,
  sha: string,
  message: string
): Promise<{ commit: string; committedAt: string }> {
  const res = await fetch(api(ref, path), {
    method: 'PUT',
    headers: { ...headers(ref), 'content-type': 'application/json' },
    body: JSON.stringify({ message, content: toBase64(text), sha, branch: ref.branch }),
  });
  if (!res.ok) throw new Error(`GitHub write ${path}: ${res.status} ${await res.text()}`);
  const body = (await res.json().catch(() => ({}))) as { commit?: { sha?: string; committer?: { date?: string } } };
  return { commit: body.commit?.sha ?? '', committedAt: body.commit?.committer?.date ?? '' };
}
