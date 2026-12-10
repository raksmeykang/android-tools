"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  downloadUrl,
  errorText,
  FileEntry,
  FileListing,
  formatBytes,
} from "@/lib/api";
import { Button, Card, ConfirmDialog, Empty, ErrorBox, Field, PromptDialog } from "@/lib/ui";

export default function FileExplorer({ serial }: { serial: string }) {
  const [path, setPath] = useState("/sdcard");
  const [listing, setListing] = useState<FileListing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [mkdirOpen, setMkdirOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<FileEntry | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const load = useCallback(
    async (target: string) => {
      if (!serial) return;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ path: target, serial });
        const data = await api<FileListing>(`/api/files?${params.toString()}`);
        setListing(data);
        setPath(data.path);
      } catch (err) {
        setError(errorText(err));
      } finally {
        setLoading(false);
      }
    },
    [serial],
  );

  useEffect(() => {
    void load("/sdcard");
  }, [load]);

  async function upload(files: FileList) {
    const form = new FormData();
    Array.from(files).forEach((file) => form.append("files", file));
    setError(null);
    try {
      await api(`/api/files/upload?path=${encodeURIComponent(path)}&serial=${encodeURIComponent(serial)}`, {
        method: "POST",
        body: form,
      });
      await load(path);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function mkdir(name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    const target = `${path.replace(/\/$/, "")}/${trimmed}`;
    setError(null);
    try {
      await api(`/api/files/mkdir?path=${encodeURIComponent(target)}&serial=${encodeURIComponent(serial)}`, {
        method: "POST",
      });
      await load(path);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function remove(entry: FileEntry, phrase: string) {
    if (phrase !== "DELETE") return;
    setError(null);
    try {
      await api(`/api/files/delete?path=${encodeURIComponent(entry.path)}&serial=${encodeURIComponent(serial)}`, {
        method: "POST",
        body: JSON.stringify({ confirm: phrase }),
      });
      await load(path);
    } catch (err) {
      setError(errorText(err));
    }
  }

  const crumbs = path.split("/").filter(Boolean);

  return (
    <Card
      title="Files"
      right={
        <div style={{ display: "flex", gap: 8 }}>
          <Button onClick={() => fileInput.current?.click()} disabled={!serial}>
            Upload
          </Button>
          <input
            ref={fileInput}
            type="file"
            multiple
            style={{ display: "none" }}
            onChange={(event) => {
              if (event.target.files?.length) void upload(event.target.files);
              event.target.value = "";
            }}
          />
          <Button onClick={() => setMkdirOpen(true)} disabled={!serial}>
            New folder
          </Button>
          <Button variant="ghost" onClick={() => void load(path)} disabled={!serial}>
            Reload
          </Button>
        </div>
      }
    >
      <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <Button variant="ghost" onClick={() => void load("/")}>
          /
        </Button>
        {crumbs.map((crumb, index) => {
          const target = "/" + crumbs.slice(0, index + 1).join("/");
          return (
            <span key={target} style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <button
                onClick={() => void load(target)}
                style={{ background: "none", border: "none", color: "var(--accent)", cursor: "pointer", padding: 0 }}
              >
                {crumb}
              </button>
              {index < crumbs.length - 1 && <span style={{ color: "var(--muted)" }}>/</span>}
            </span>
          );
        })}
        {listing && listing.parent !== path && (
          <Button variant="ghost" onClick={() => void load(listing.parent)}>
            up
          </Button>
        )}
        <div style={{ flex: 1 }} />
        <Field value={path} onChange={setPath} width={340} onEnter={() => void load(path)} />
        <Button onClick={() => void load(path)} disabled={!serial}>
          Go
        </Button>
      </div>

      <ErrorBox error={error} onClose={() => setError(null)} />

      <div style={{ overflow: "auto", maxHeight: "calc(100vh - 330px)" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "left", color: "var(--muted)", fontSize: 12 }}>
              <th style={{ padding: "6px 4px" }}>Name</th>
              <th style={{ padding: "6px 4px" }}>Size</th>
              <th style={{ padding: "6px 4px" }}>Mode</th>
              <th style={{ padding: "6px 4px" }}>Modified</th>
              <th style={{ padding: "6px 4px" }} />
            </tr>
          </thead>
          <tbody>
            {listing?.entries.map((entry) => (
              <tr key={entry.path} style={{ borderTop: "1px solid var(--border)" }}>
                <td style={{ padding: "8px 6px" }}>
                  <button
                    onClick={() => (entry.type === "dir" ? void load(entry.path) : undefined)}
                    style={{
                      background: "none",
                      border: "none",
                      color: entry.type === "dir" ? "var(--accent)" : "var(--text)",
                      cursor: entry.type === "dir" ? "pointer" : "default",
                      padding: "8px 0",
                      minHeight: 44,
                      fontSize: 13,
                    }}
                  >
                    <span style={{ color: "var(--muted)", fontSize: 11, marginRight: 8 }}>
                      {entry.type === "dir" ? "DIR" : entry.type === "link" ? "LINK" : "FILE"}
                    </span>
                    {entry.name}
                  </button>
                  {entry.linkTarget && (
                    <span style={{ color: "var(--muted)", fontSize: 12 }}> → {entry.linkTarget}</span>
                  )}
                </td>
                <td style={{ padding: "8px 6px", color: "var(--muted)" }}>
                  {entry.type === "dir" ? "-" : formatBytes(entry.size)}
                </td>
                <td style={{ padding: "8px 6px", fontFamily: "var(--mono)", fontSize: 12 }}>{entry.permissions}</td>
                <td style={{ padding: "8px 6px", color: "var(--muted)", fontSize: 12 }}>{entry.modified}</td>
                <td style={{ padding: "8px 6px", textAlign: "right", whiteSpace: "nowrap" }}>
                  {entry.type !== "dir" && (
                    <Button
                      variant="ghost"
                      title="Download"
                      onClick={() =>
                        window.open(
                          downloadUrl(
                            `/api/files/download?path=${encodeURIComponent(entry.path)}&serial=${encodeURIComponent(serial)}`,
                          ),
                          "_blank",
                        )
                      }
                    >
                      Download
                    </Button>
                  )}
                  <Button variant="danger" title="Delete" onClick={() => setDeleteTarget(entry)}>
                    Delete
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!listing?.entries.length && !loading && (
          <Empty>{serial ? "Empty directory" : "Connect a device first"}</Empty>
        )}
        {loading && <Empty>loading...</Empty>}
      </div>
      {mkdirOpen && (
        <PromptDialog
          title="New folder"
          body={`Create folder inside ${path}`}
          placeholder="Folder name"
          confirmLabel="Create"
          onCancel={() => setMkdirOpen(false)}
          onConfirm={(name) => {
            setMkdirOpen(false);
            void mkdir(name);
          }}
        />
      )}
      {deleteTarget && (
        <PromptDialog
          title={`Delete ${deleteTarget.name}?`}
          body="Type DELETE to permanently remove this item."
          placeholder="Type DELETE to confirm"
          confirmLabel="Delete"
          onCancel={() => setDeleteTarget(null)}
          onConfirm={(phrase) => {
            const target = deleteTarget;
            setDeleteTarget(null);
            if (target) void remove(target, phrase);
          }}
        />
      )}
    </Card>
  );
}
