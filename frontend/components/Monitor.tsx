"use client";

import { useEffect, useRef, useState } from "react";
import { api, errorText, Metrics } from "@/lib/api";
import { Badge, Bar, Card, Empty, ErrorBox } from "@/lib/ui";

function Sparkline({ values, color, height = 40 }: { values: number[]; color: string; height?: number }) {
  const width = 240;
  if (values.length < 2) {
    return <svg width={width} height={height} />;
  }
  const max = Math.max(100, ...values);
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * width;
      const y = height - (value / max) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg width={width} height={height} style={{ display: "block" }}>
      <polyline points={points} fill="none" stroke={color} strokeWidth={1.5} />
    </svg>
  );
}

function statusText(status?: number): string {
  const map: Record<number, string> = {
    1: "unknown",
    2: "charging",
    3: "discharging",
    4: "not charging",
    5: "full",
  };
  return status ? (map[status] ?? String(status)) : "-";
}

export default function Monitor({ serial }: { serial: string }) {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [history, setHistory] = useState<{ cpu: number; mem: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!serial) return;
    let cancelled = false;

    async function tick() {
      try {
        const data = await api<Metrics>(`/api/metrics?serial=${encodeURIComponent(serial)}`);
        if (cancelled) return;
        setMetrics(data);
        setError(null);
        setHistory((prev) => {
          const next = prev.concat({ cpu: data.cpu.totalPct, mem: data.memory.usedPct });
          return next.length > 60 ? next.slice(next.length - 60) : next;
        });
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      }
    }

    void tick();
    timer.current = window.setInterval(() => void tick(), 2000);
    return () => {
      cancelled = true;
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [serial]);

  if (!serial) {
    return (
      <Card title="Monitor">
        <Empty>Connect a device first</Empty>
      </Card>
    );
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 12 }}>
      <ErrorBox error={error} onClose={() => setError(null)} />

      <Card title="CPU" right={<Badge>{metrics ? `${metrics.cpu.totalPct}%` : "-"}</Badge>}>
        <Sparkline values={history.map((entry) => entry.cpu)} color="#6c8cff" />
        <div style={{ marginTop: 8, maxHeight: 260, overflow: "auto" }}>
          {metrics?.cpu.top.map((process) => (
            <div key={`${process.pid}-${process.process}`} style={{ padding: "2px 0", fontSize: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {process.process} <span style={{ color: "var(--muted)" }}>({process.pid})</span>
                </span>
                <span>{process.cpuPct}%</span>
              </div>
              <Bar pct={process.cpuPct} color="#6c8cff" />
            </div>
          ))}
          {!metrics && <Empty>collecting...</Empty>}
        </div>
      </Card>

      <Card title="Memory" right={<Badge>{metrics ? `${metrics.memory.usedPct}%` : "-"}</Badge>}>
        <Sparkline values={history.map((entry) => entry.mem)} color="#37c6a2" />
        {metrics && (
          <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
            <Bar pct={metrics.memory.usedPct} color="#37c6a2" />
            <div style={{ color: "var(--muted)", fontSize: 12 }}>
              {metrics.memory.usedMb} MB used of {metrics.memory.totalMb} MB ({metrics.memory.availableMb} MB available)
              {metrics.memory.swapTotalMb ? ` · swap ${metrics.memory.swapTotalMb} MB` : ""}
            </div>
          </div>
        )}
      </Card>

      <Card title="Battery">
        {metrics && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <strong style={{ fontSize: 22 }}>{metrics.battery.level ?? "?"}%</strong>
              <Badge color={metrics.battery.usbPowered || metrics.battery.acPowered ? "#37c6a2" : "#8b93a7"}>
                {statusText(metrics.battery.status)}
                {metrics.battery.usbPowered ? " · usb" : metrics.battery.acPowered ? " · ac" : ""}
              </Badge>
            </div>
            <Bar pct={metrics.battery.level ?? 0} color="#f5b544" />
            <div style={{ color: "var(--muted)", fontSize: 12 }}>
              {metrics.battery.temperatureC ?? "?"} °C · {metrics.battery.voltage ?? "?"} mV · health {metrics.battery.health ?? "?"}
            </div>
          </div>
        )}
      </Card>

      <Card title="System">
        {metrics && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              load {metrics.load.join(" / ")} · uptime {metrics.uptimeSec ? Math.round(metrics.uptimeSec / 60) : "?"} min
            </div>
            {metrics.disk.map((disk) => (
              <div key={disk.mount}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 220 }}>
                    {disk.mount}
                  </span>
                  <span>{disk.usedPct}%</span>
                </div>
                <Bar pct={disk.usedPct} color={disk.usedPct > 90 ? "#ff5d6c" : "#6c8cff"} />
                <div style={{ color: "var(--muted)", fontSize: 11 }}>
                  {(disk.usedKb / 1024 / 1024).toFixed(1)} GB used of {(disk.sizeKb / 1024 / 1024).toFixed(1)} GB
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
