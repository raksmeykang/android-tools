"use client";

import { useCallback, useEffect, useState } from "react";
import AppManager from "@/components/AppManager";
import DeviceBar from "@/components/DeviceBar";
import FileExplorer from "@/components/FileExplorer";
import LogcatViewer from "@/components/LogcatViewer";
import Monitor from "@/components/Monitor";
import ScreenMirror from "@/components/ScreenMirror";
import SystemPanel from "@/components/SystemPanel";
import Terminal from "@/components/Terminal";
import { api, Device, DeviceList, errorText, getToken, setToken } from "@/lib/api";
import { ErrorBox } from "@/lib/ui";

const TABS = [
  { id: "apps", label: "Apps" },
  { id: "files", label: "Files" },
  { id: "logcat", label: "Logcat" },
  { id: "shell", label: "Shell" },
  { id: "screen", label: "Screen" },
  { id: "monitor", label: "Monitor" },
  { id: "system", label: "System" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export default function Home() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [serial, setSerial] = useState("");
  const [tab, setTab] = useState<TabId>("apps");
  const [available, setAvailable] = useState(true);
  const [hint, setHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tokenValue, setTokenValue] = useState("");

  useEffect(() => {
    setTokenValue(getToken());
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await api<DeviceList>("/api/devices");
      setDevices(data.devices);
      setAvailable(data.available);
      setHint(data.hint ?? null);
      setError(null);
      setSerial((current) => {
        const ready = data.devices.filter((device) => device.state === "device");
        if (current && ready.some((device) => device.serial === current)) return current;
        return ready[0]?.serial ?? "";
      });
    } catch (err) {
      setError(errorText(err));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  return (
    <>
      <style>{`
        /* Hallmark · shell tabs · keyboard accessible */
        .atools-shell { max-width: 1400px; margin: 0 auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
        .atools-header { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; min-width: 0; }
        .atools-title { font-size: 20px; margin: 0; letter-spacing: -0.01em; display: flex; align-items: center; gap: 10px; }
        .atools-mark { width: 28px; height: 28px; border-radius: 8px; background: var(--text); color: var(--bg); display: inline-flex; align-items: center; justify-content: center; font-size: 16px; font-weight: 800; flex-shrink: 0; }
        .atools-subtitle { color: var(--muted); font-size: 12px; }
        .atools-tabs { display: flex; gap: 4px; flex-wrap: wrap; border-bottom: 1px solid var(--border); padding-bottom: 8px; }
        .atools-tab { min-height: 44px; padding: 10px 16px; border-radius: var(--radius); border: 1px solid transparent; background: transparent; color: var(--muted); cursor: pointer; font-weight: 600; font-size: 14px; }
        .atools-tab:hover { color: var(--text); background: var(--panel); border-color: var(--border); }
        .atools-tab:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
        .atools-tab[aria-selected="true"] { color: var(--text); background: var(--panel); border-color: var(--text); }
        @media (max-width: 768px) {
          .atools-shell { padding: 12px; }
          .atools-tabs { overflow-x: auto; flex-wrap: nowrap; }
          .atools-tab { flex-shrink: 0; }
        }
      `}</style>
    <main className="atools-shell">
      <header className="atools-header">
        <h1 className="atools-title">
          <span className="atools-mark" aria-hidden="true">A</span> Android Tools
        </h1>
        <span className="atools-subtitle">adb / fastboot control panel</span>
        <div style={{ flex: 1 }} />
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--muted)" }}>
          API token
          <input
            type="password"
            value={tokenValue}
            placeholder="optional ATOOLS_TOKEN"
            onChange={(event) => {
              setTokenValue(event.target.value);
              setToken(event.target.value);
            }}
            style={{
              background: "var(--bg)",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius)",
              padding: "10px 12px",
              minHeight: 44,
              width: 200,
              color: "var(--text)",
            }}
          />
        </label>
      </header>

      {!available && (
        <ErrorBox
          error={hint ?? "adb not found on this machine. Install Android platform-tools or set ADB_PATH."}
        />
      )}
      <ErrorBox error={error} onClose={() => setError(null)} />

      <DeviceBar devices={devices} serial={serial} onSerial={setSerial} refresh={() => void refresh()} />

      <nav className="atools-tabs" role="tablist" aria-label="Tool sections">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            role="tab"
            aria-selected={tab === entry.id}
            onClick={() => setTab(entry.id)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                const idx = TABS.findIndex((t) => t.id === tab);
                const next = e.key === "ArrowRight" ? (idx + 1) % TABS.length : (idx - 1 + TABS.length) % TABS.length;
                setTab(TABS[next].id);
              }
            }}
            className="atools-tab"
          >
            {entry.label}
          </button>
        ))}
      </nav>

      <div>
        {tab === "apps" && <AppManager key={`apps-${serial}`} serial={serial} />}
        {tab === "files" && <FileExplorer key={`files-${serial}`} serial={serial} />}
        {tab === "logcat" && <LogcatViewer key={`logcat-${serial}`} serial={serial} />}
        {tab === "shell" && <Terminal key={`shell-${serial}`} serial={serial} />}
        {tab === "screen" && <ScreenMirror key={`screen-${serial}`} serial={serial} />}
        {tab === "monitor" && <Monitor key={`monitor-${serial}`} serial={serial} />}
        {tab === "system" && <SystemPanel key={`system-${serial}`} serial={serial} />}
      </div>
    </main>
    </>
  );
}
