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
    <main style={{ maxWidth: 1400, margin: "0 auto", padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <header style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ fontSize: 20, margin: 0 }}>
          <span style={{ color: "var(--accent-2)" }}>⬡</span> Android Tools
        </h1>
        <span style={{ color: "var(--muted)", fontSize: 12 }}>adb / fastboot control panel</span>
        <div style={{ flex: 1 }} />
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--muted)" }}>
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
              background: "#0e1320",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "5px 10px",
              width: 200,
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

      <nav style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {TABS.map((entry) => (
          <button
            key={entry.id}
            onClick={() => setTab(entry.id)}
            style={{
              padding: "7px 14px",
              borderRadius: 8,
              border: "1px solid",
              borderColor: tab === entry.id ? "#3d55ad" : "transparent",
              background: tab === entry.id ? "#2b3f86" : "transparent",
              color: tab === entry.id ? "#fff" : "var(--muted)",
              cursor: "pointer",
            }}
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
  );
}
