export type Candidate = { path: string; sha: string };
export function repository(value: string) {
  const match =
    /^(?:https:\/\/github\.com\/)?([a-z0-9][a-z0-9-]{0,38})\/([a-z0-9_][\w.-]{0,99})\/?$/i.exec(
      value.trim(),
    );
  if (!match) throw Error("Enter a public GitHub repository as owner/repo.");
  return match[1] + "/" + match[2].replace(/\.git$/, "");
}
async function api(repo: string, path: string) {
  const r = await fetch(
    "https://api.github.com/repos/" + repository(repo) + "/git/" + path,
    {
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(14000),
    },
  );
  if (!r.ok)
    throw Error(
      r.status === 403 || r.status === 429
        ? "GitHub rate limit. Import a local file instead."
        : "GitHub could not read this public repository.",
    );
  return r.json();
}
export async function findTools(repo: string) {
  const data = await api(repo, "trees/HEAD?recursive=1");
  const files: Candidate[] = data.tree
    .filter(
      (a: { size: number; type: string; path: string }) =>
        a.type === "blob" &&
        a.size <= 20000 &&
        /\.json$/i.test(a.path) &&
        !/(package(-lock)?|tsconfig|vercel|settings|credentials)\.json$/i.test(
          a.path,
        ),
    )
    .sort(
      (a: Candidate, b: Candidate) =>
        Number(/tools?|functions?|mcp/i.test(b.path)) -
        Number(/tools?|functions?|mcp/i.test(a.path)),
    )
    .slice(0, 40);
  return { files, truncated: !!data.truncated };
}
export async function readTools(repo: string, file: Candidate) {
  if (!/^[a-f0-9]{40}$/.test(file.sha)) throw Error("Invalid GitHub object.");
  const data = await api(repo, "blobs/" + file.sha);
  if (data.size > 20000 || data.encoding !== "base64")
    throw Error("Expected a JSON file under 20 KB.");
  const raw = JSON.parse(
    new TextDecoder().decode(
      Uint8Array.from(atob(data.content), (c) => c.charCodeAt(0)),
    ),
  );
  const tools = Array.isArray(raw)
    ? raw
    : (raw?.tools ?? raw?.functions ?? raw?.result?.tools ?? raw?.input?.tools);
  if (
    !Array.isArray(tools) ||
    !tools.length ||
    !tools.every(
      (t) =>
        t?.function?.name ||
        (t?.name && (t.params || t.inputSchema || t.parameters)),
    )
  )
    throw Error("No compatible functions here. Choose another JSON file.");
  return tools;
}
