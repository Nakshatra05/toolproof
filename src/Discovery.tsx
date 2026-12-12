import { useState } from "react";
import { findTools, readTools, repository, type Candidate } from "./github";
export function Discovery({ onLoad }: { onLoad: (tools: unknown) => void }) {
  const [url, enter] = useState("");
  const [repo, setRepo] = useState("");
  const [files, setFiles] = useState<Candidate[]>([]);
  const [busy, lock] = useState(false);
  const [msg, note] = useState("");
  async function load(file?: Candidate) {
    lock(true);
    note("");
    try {
      if (file) {
        onLoad(await readTools(repo, file));
        note(
          "Loaded " +
            file.path +
            " at " +
            file.sha.slice(0, 8) +
            ". Review the JSON before generating.",
        );
      } else {
        const id = repository(url);
        const found = await findTools(id);
        setRepo(id);
        setFiles(found.files);
        if (!found.files.length) note("No small JSON files found.");
        else
          note(
            "Choose a JSON file. Tool, function and MCP names are listed first." +
              (found.truncated ? " GitHub truncated this tree." : ""),
          );
      }
    } catch (e) {
      note(e instanceof Error ? e.message : "Could not read GitHub.");
    } finally {
      lock(false);
    }
  }
  return (
    <details className="discovery">
      <summary>Discover tools on GitHub</summary>
      <p>
        Read public JSON files from the default branch. No repository code runs.
        Up to 40 candidates under 20 KB.
      </p>
      <div className="rail">
        <input
          value={url}
          onChange={(e) => {
            enter(e.target.value);
            setFiles([]);
            note("");
          }}
          placeholder="owner/repository"
          aria-label="Public GitHub repository"
        />
        <button disabled={busy} onClick={() => load()}>
          Find files
        </button>
      </div>
      <p role="status">{msg}</p>
      <div className="filelist">
        {files.map((f) => (
          <button disabled={busy} key={f.path} onClick={() => load(f)}>
            {f.path}
          </button>
        ))}
      </div>
    </details>
  );
}
