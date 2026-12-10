"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  downloadUrl,
  errorText,
  PackageDetail,
  PackageRow,
} from "@/lib/api";
import { Badge, Button, Card, ConfirmDialog, Empty, ErrorBox, Field, KV } from "@/lib/ui";

function Icon({ d, label }: { d: string; label: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <title>{label}</title>
      <path d={d} fill="currentColor" />
    </svg>
  );
}

export default function AppManager({ serial }: { serial: string }) {
  const [rows, setRows] = useState<PackageRow[]>([]);
  const [query, setQuery] = useState("");
  const [includeSystem, setIncludeSystem] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<PackageDetail | null>(null);
  const [output, setOutput] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; body?: string; confirmLabel?: string; run: () => void } | null>(null);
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
          <pre style={{ background: "var(--panel-2)", border: "1px solid var(--border)", padding: 12, borderRadius: "var(--radius)", overflow: "auto", maxHeight: 120 }}>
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
                        <Badge color="red">disabled</Badge>
                      </span>
                    )}
                  </td>
                  <td style={{ padding: "5px 4px" }}>
                    <Badge color={row.system ? undefined : "green"}>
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
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <Icon d="M4 2.5v11l9-5.5-9-5.5z" label="Launch" /> Launch
                      </span>
                    </Button>
                    <Button variant="ghost" title="Force stop" onClick={() => void action(() => api(`/api/packages/stop?${pkg(row.package)}`, { method: "POST" }))}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <Icon d="M3.5 3.5h9v9h-9z" label="Stop" /> Stop
                      </span>
                    </Button>
                    <Button variant="ghost" title="Download APK" onClick={() => window.open(downloadUrl(`/api/packages/apk?${pkg(row.package)}`), "_blank")}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <Icon d="M8 1.5v8.5M4.5 7l3.5 3.5L11.5 7M3 13.5h10" label="Download" /> APK
                      </span>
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
                      {row.disabled ? "Enable" : "Disable"}
                    </Button>
                    <Button
                      variant="danger"
                      title="Uninstall"
                      onClick={() => {
                        setConfirm({
                          title: `Uninstall ${row.package}?`,
                          body: "This removes the app and its data.",
                          confirmLabel: "Uninstall",
                          run: () =>
                            void action(() =>
                              api(`/api/packages/uninstall?${pkg(row.package)}`, { method: "POST" }),
                            ),
                        });
                      }}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <Icon d="M4 4l8 8M12 4l-8 8" label="Uninstall" /> Uninstall
                      </span>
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
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                {detail.permissions
                  .filter((permission) => permission.granted)
                  .map((permission) => (
                    <Badge key={permission.name} color="green">
                      {permission.name.replace("android.permission.", "")}
                    </Badge>
                  ))}
              </div>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <Button
              variant="danger"
              onClick={() => {
                setConfirm({
                  title: `Clear all data of ${detail.package}?`,
                  body: "This removes app data and cannot be undone.",
                  confirmLabel: "Clear data",
                  run: () => void action(() => api(`/api/packages/clear?${pkg(detail.package)}`, { method: "POST" })),
                });
              }}
            >
              Clear data
            </Button>
            <Button
              onClick={() => {
                const name = `${detail.package}-permissions.txt`;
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
      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          body={confirm.body}
          confirmLabel={confirm.confirmLabel}
          onConfirm={() => {
            const run = confirm.run;
            setConfirm(null);
            run();
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
