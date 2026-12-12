import { useState, useRef } from "react";
import { Cloud, Link2, LockKeyhole, X } from "lucide-react";
import {
  readCloud,
  writeCloud,
  generateKey,
  removeCloud,
  dashboardURL,
  type Workspace,
} from "./cloud";
import type { Run, Suite } from "./records";
export function Vault({
  saved,
  recent,
  restore,
  disabled,
}: {
  saved: Suite[];
  recent: Run[];
  restore: (w: Workspace) => void;
  disabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [secret, key] = useState("");
  const [title, name] = useState("My project");
  const [rev, version] = useState("");
  const [text, notify] = useState("");
  const [busy, setBusy] = useState(false);
  const [reveal, show] = useState(false);
  async function sync(op: "load" | "save" | "delete") {
    setBusy(true);
    notify("Contacting private storage…");
    try {
      if (op === "load") {
        const { value, revision } = await readCloud(secret);
        if (
          !confirm(
            "Open " +
              value.title +
              " from " +
              new Date(value.updated).toLocaleString() +
              "? This replaces the suites and run history on this device. Save any changes first.",
          )
        ) {
          notify("Local data kept.");
          return;
        }
        restore(value);
        version(revision);
        name(value.title);
        notify(
          "Opened " +
            value.saved.length +
            " suites and " +
            value.recent.length +
            " runs.",
        );
      } else if (op === "save") {
        if (!title.trim()) throw Error("Give this workspace a name.");
        const revision = await writeCloud(
          secret,
          {
            title: title.trim(),
            saved,
            recent,
            updated: new Date().toISOString(),
          },
          rev || undefined,
        );
        version(revision);
        notify(
          "Saved " +
            saved.length +
            " suites and " +
            recent.length +
            " runs. Keep your key to open this project again.",
        );
      } else {
        if (
          !confirm(
            "Permanently delete the cloud copy? Your local history will stay here.",
          )
        ) {
          notify("No changes.");
          return;
        }
        await removeCloud(secret, rev);
        key("");
        version("");
        notify("Cloud copy removed.");
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "Please retry.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="btn small"
        disabled={disabled}
        onClick={() => dialog.current?.showModal()}
      >
        <Cloud size={17} />
        {rev ? "Save project" : "Workspace"}
      </button>
      <dialog ref={dialog}>
        <div className="rail">
          <h3>Private workspace</h3>
          <button
            aria-label="Close workspace"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        <p>
          Save your local suites and My runs as an encrypted project. Use the
          same key on another device to reopen it. Save manually after changes.
        </p>
        <label>
          Project name
          <input
            value={title}
            maxLength={70}
            onChange={(e) => name(e.target.value)}
          />
        </label>
        <div className="rail">
          <b>
            <LockKeyhole size={15} /> Workspace key
          </b>
          <button
            disabled={busy}
            onClick={() => {
              if (
                secret &&
                !confirm(
                  "Switch keys? Keep the current key somewhere safe first.",
                )
              )
                return;
              key(generateKey());
              version("");
              show(true);
              notify("Copy your new key before saving.");
            }}
          >
            Create new key
          </button>
        </div>
        <input
          aria-label="Workspace key"
          autoComplete="off"
          type={reveal ? "text" : "password"}
          value={secret}
          placeholder="Paste an existing key or create one"
          onChange={(e) => {
            key(e.target.value.trim());
            version("");
            notify("");
          }}
        />
        <div className="rail">
          <button onClick={() => show(!reveal)}>
            {reveal ? "Hide" : "Show"} key
          </button>
          <button
            disabled={!secret}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(secret);
                notify("Copied. Keep this in your password manager.");
              } catch {
                show(true);
                notify("Select the key to copy it.");
              }
            }}
          >
            Copy key
          </button>
        </div>
        <p>
          Anyone with this key can read, replace or delete this project.
          Toolproof cannot recover it. This tab forgets the key on reload. Your
          local copies remain on this device.
        </p>
        <div className="rail left">
          <button
            className="btn small green"
            disabled={!secret || busy}
            onClick={() => sync("save")}
          >
            Save to cloud
          </button>
          <button
            className="btn small"
            disabled={!secret || busy}
            onClick={() => sync("load")}
          >
            Open project
          </button>
          {rev && (
            <button disabled={busy} onClick={() => sync("delete")}>
              Delete cloud copy
            </button>
          )}
        </div>
        <p role="status">{text}</p>
      </dialog>
    </>
  );
}
export function ShareDashboard({ rows }: { rows: Run[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [url, set] = useState("");
  const [msg, tell] = useState("");
  return (
    <>
      <button
        onClick={() => {
          set("");
          tell("");
          try {
            set(dashboardURL(rows));
          } catch (e) {
            tell(String(e));
          }
          dialog.current?.showModal();
        }}
      >
        <Link2 size={16} /> Share view
      </button>
      <dialog ref={dialog}>
        <div className="rail">
          <h3>Share {rows.length} runs</h3>
          <button
            aria-label="Close dashboard link"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        {url && (
          <>
            <p>
              The link contains all prompts, replies, tools and traces in this
              results view. Anyone with it can read the snapshot. It cannot be
              revoked. Long links may be shortened by messaging services.
            </p>
            <input
              readOnly
              aria-label="Dashboard link"
              value={url}
              onFocus={(e) => e.target.select()}
            />
            <button
              className="btn small green"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  tell("Link copied");
                } catch {
                  tell("Select the URL and copy it manually.");
                }
              }}
            >
              Copy link
            </button>
          </>
        )}
        <p role="status">{msg}</p>
      </dialog>
    </>
  );
}
