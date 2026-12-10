"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  downloadUrl,
  errorText,
  PackageDetail,
  PackageRow,
} from "@/lib/api";
import { Badge, Button, Card, Empty, ErrorBox, Field, KV } from "@/lib/ui";

export default function AppManager({ serial }: { serial: string }) {
  const [rows, setRows] = useState<PackageRow[]>([]);
  const [query, setQuery] = useState("");
  const [includeSystem, setIncludeSystem] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<PackageDetail | null>(null);
  const [output, setOutput] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    if (!serial) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        serial,
        q: query,
        include_system: String(includeSystem),
      });
      const data = await api<{ packages: PackageRow[] }>(`/api/packages?${params.toString()}`);
      setRows(data.packages);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [serial, query, includeSystem]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 250);
    return () => clearTimeout(timer);
  }, [load]);

  async function action(task: () => Promise<unknown>) {
    setError(null);
    try {
      await task();
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  function pkg(packageName: string): string {
    return `package=${encodeURIComponent(packageName)}&serial=${encodeURIComponent(serial)}`;
  }

  async function upload(file: File) {
    const form = new FormData();
    form.append("file", file);
    await action(async () => {
      const result = await api<{ ok: boolean; output: string }>(
        `/api/packages/install?serial=${encodeURIComponent(serial)}`,
        { method: "POST", body: form },
      );
      setOutput(result.output);
    });
  }

  async function showDetail(packageName: string) {
    setError(null);
    try {
      const data = await api<PackageDetail>(
        `/api/packages/detail?package=${encodeURIComponent(packageName)}&serial=${encodeURIComponent(serial)}`,
      );
      setDetail(data);
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: detail ? "1fr 340px" : "1fr", gap: 12 }}>
      <Card
        title={`Packages ${serial ? "" : "(no device)"}`}
        right={
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Badge>{rows.length}</Badge>
            <Button variant="primary" onClick={() => fileInput.current?.click()} disabled={!serial}>
              Install APK
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".apk"
              style={{ display: "none" }}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
                event.target.value = "";
              }}
            />
          </div>
        }
      >
        <div style={{ display: "flex", gap: 10, marginBottom: 10, alignItems: "center" }}>
          <Field value={query} onChange={setQuery} placeholder="Filter packages..." width={280} />
          <label style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--muted)" }}>
            <input
              type="checkbox"
              checked={includeSystem}
              onChange={(event) => setIncludeSystem(event.target.checked)}
            />
            show system apps
          </label>
          {loading && <span style={{ color: "var(--muted)" }}>loading...</span>}
        </div>

        <ErrorBox error={error} onClose={() => setError(null)} />
        {output && (
          <pre style={{ background: "#0e1320", padding: 10, borderRadius: 8, overflow: "auto", maxHeight: 120 }}>
            {output}
          </pre>
        )}

        <div style={{ overflow: "auto", maxHeight: "calc(100vh - 330px)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ textAlign: "left", color: "var(--muted)", fontSize: 12 }}>
                <th style={{ padding: "6px 4px" }}>Package</th>
                <th style={{ padding: "6px 4px" }}>Type</th>
                <th style={{ padding: "6px 4px" }}>APK</th>
                <th style={{ padding: "6px 4px" }} />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.package} style={{ borderTop: "1px solid var(--border)" }}>
                  <td style={{ padding: "5px 4px" }}>
                    <button
                      onClick={() => void showDetail(row.package)}
                      style={{ background: "none", border: "none", color: "var(--accent)", cursor: "pointer", padding: 0 }}
                    >
                      {row.package}
                    </button>
                    {row.disabled && (
                      <span style={{ marginLeft: 6 }}>
                        <Badge color="#ff5d6c">disabled</Badge>
                      </span>
                    )}
                  </td>
                  <td style={{ padding: "5px 4px" }}>
                    <Badge color={row.system ? "#8b93a7" : "#37c6a2"}>
                      {row.system ? "system" : "user"}
                    </Badge>
                  </td>
                  <td
                    style={{
                      padding: "5px 4px",
                      color: "var(--muted)",
                      fontSize: 11,
                      maxWidth: 260,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                    title={row.apk}
                  >
                    {row.apk}
                  </td>
                  <td style={{ padding: "5px 4px", whiteSpace: "nowrap", textAlign: "right" }}>
                    <Button variant="ghost" title="Launch" onClick={() => void action(() => api(`/api/packages/launch?${pkg(row.package)}`, { method: "POST" }))}>
                      ▶
                    </Button>
                    <Button variant="ghost" title="Force stop" onClick={() => void action(() => api(`/api/packages/stop?${pkg(row.package)}`, { method: "POST" }))}>
                      ■
                    </Button>
                    <Button variant="ghost" title="Download APK" onClick={() => window.open(downloadUrl(`/api/packages/apk?${pkg(row.package)}`), "_blank")}>
                      ⬇
                    </Button>
                    <Button
                      variant="ghost"
                      title={row.disabled ? "Enable" : "Disable"}
                      onClick={() =>
                        void action(() =>
                          api(`/api/packages/${row.disabled ? "enable" : "disable"}?${pkg(row.package)}`, { method: "POST" }),
                        )
                      }
                    >
                      {row.disabled ? "on" : "off"}
                    </Button>
                    <Button
                      variant="danger"
                      title="Uninstall"
                      onClick={() => {
                        if (window.confirm(`Uninstall ${row.package}?`)) {
                          void action(() =>
                            api(`/api/packages/uninstall?${pkg(row.package)}`, { method: "POST" }),
                          );
                        }
                      }}
                    >
                      ✕
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && !loading && <Empty>{serial ? "No packages" : "Connect a device first"}</Empty>}
        </div>
      </Card>

      {detail && (
        <Card
          title={detail.package}
          right={<Button variant="ghost" onClick={() => setDetail(null)}>close</Button>}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <KV k="Version" v={`${detail.versionName ?? "?"} (${detail.versionCode ?? "?"})`} />
            <KV k="minSdk / targetSdk" v={`${detail.minSdk ?? "?"} / ${detail.targetSdk ?? "?"}`} />
            <KV k="UID" v={detail.uid} />
            <KV k="Data dir" v={detail.dataDir} />
            <KV k="Install times" v={detail.installTimes.join(", ") || "-"} />
          </div>
          <h4 style={{ marginTop: 12 }}>Granted permissions ({detail.permissions.filter((p) => p.granted).length})</h4>
          <div style={{ maxHeight: 320, overflow: "auto", display: "flex", flexWrap: "wrap", gap: 4 }}>
            {detail.permissions
              .filter((permission) => permission.granted)
              .map((permission) => (
                <Badge key={permission.name} color="#37c6a2">
                  {permission.name.replace("android.permission.", "")}
                </Badge>
              ))}
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <Button
              variant="danger"
              onClick={() => {
                if (window.confirm(`Clear all data of ${detail.package}?`)) {
                  void action(() => api(`/api/packages/clear?${pkg(detail.package)}`, { method: "POST" }));
                }
              }}
            >
              Clear data
            </Button>
            <Button
              onClick={() => {
                const name = window.prompt("Save permissions to file name?", `${detail.package}-permissions.txt`);
                if (!name) return;
                const text = detail.permissions
                  .map((permission) => `${permission.granted ? "granted  " : "denied   "}${permission.name}`)
                  .join("\n");
                const blob = new Blob([text], { type: "text/plain" });
                const link = document.createElement("a");
                link.href = URL.createObjectURL(blob);
                link.download = name;
                link.click();
                URL.revokeObjectURL(link.href);
              }}
            >
              Export permissions
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
