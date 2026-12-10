"use client";

import { useState } from "react";
import { api, Device, errorText } from "@/lib/api";
import { Badge, Button, ErrorBox, Field } from "@/lib/ui";

export default function DeviceBar({
  devices,
  serial,
  onSerial,
  refresh,
}: {
  devices: Device[];
  serial: string;
  onSerial: (serial: string) => void;
  refresh: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [connectHost, setConnectHost] = useState("");
  const [pairHost, setPairHost] = useState("");
  const [pairPort, setPairPort] = useState("");
  const [pairCode, setPairCode] = useState("");
  const [wireless, setWireless] = useState(false);

  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await task();
      refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function connect() {
    const trimmed = connectHost.trim();
    if (!trimmed) return;
    const [host, port] = trimmed.includes(":") ? trimmed.split(":") : [trimmed, "5555"];
    void run(() =>
      api("/api/devices/connect", {
        method: "POST",
        body: JSON.stringify({ host, port: Number(port) }),
      }),
    );
  }

  function pair() {
    void run(() =>
      api("/api/devices/pair", {
        method: "POST",
        body: JSON.stringify({
          host: pairHost.trim(),
          port: Number(pairPort),
          code: pairCode.trim(),
        }),
      }),
    );
  }

  function disconnect() {
    void run(() => api("/api/devices/disconnect", { method: "POST" }));
  }

  return (
    <div
      style={{
        background: "var(--panel)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius)",
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <select
          value={serial}
          onChange={(event) => onSerial(event.target.value)}
          aria-label="Select device"
          style={{
            background: "var(--bg)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            padding: "10px 12px",
            minHeight: 44,
            minWidth: 260,
            color: "var(--text)",
          }}
        >
          <option value="">Select a device...</option>
          {devices.map((device) => (
            <option key={device.serial} value={device.serial} disabled={device.state !== "device"}>
              {device.model ? `${device.model} (${device.serial})` : device.serial} - {device.state}
            </option>
          ))}
        </select>
        {devices.map((device) => (
          <Badge
            key={device.serial}
            color={device.state === "device" ? "green" : device.state === "unauthorized" ? "yellow" : "red"}
          >
            {device.serial}: {device.state}
            {device.connection === "network" ? " (wifi)" : ""}
          </Badge>
        ))}
        <Button variant="ghost" onClick={refresh} disabled={busy}>
          Refresh
        </Button>
        <Button variant="ghost" onClick={() => setWireless((value) => !value)}>
          {wireless ? "Hide wireless" : "Wireless / pairing"}
        </Button>
        {devices.length > 0 && (
          <Button variant="danger" onClick={disconnect} disabled={busy}>
            Disconnect all
          </Button>
        )}
      </div>

      {wireless && (
        <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
          <Field
            label="Connect (host or host:port)"
            value={connectHost}
            onChange={setConnectHost}
            placeholder="192.168.1.50:5555"
            width={260}
            onEnter={connect}
          />
          <Button variant="primary" onClick={connect} disabled={busy}>
            Connect
          </Button>
          <span style={{ width: 16 }} />
          <Field label="Pair host" value={pairHost} onChange={setPairHost} placeholder="192.168.1.50" width={180} />
          <Field label="Port" value={pairPort} onChange={setPairPort} placeholder="37000" width={90} />
          <Field label="Code" value={pairCode} onChange={setPairCode} placeholder="6-digit code" width={120} onEnter={pair} />
          <Button variant="primary" onClick={pair} disabled={busy}>
            Pair
          </Button>
          <span style={{ color: "var(--muted)", fontSize: 12 }}>
            Android 11+: Settings → Developer options → Wireless debugging → Pair device with pairing code.
          </span>
        </div>
      )}

      <ErrorBox error={error} onClose={() => setError(null)} />
    </div>
  );
}
