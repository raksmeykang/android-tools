"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { wsUrl } from "@/lib/api";
import { Badge, Button, Card, Field } from "@/lib/ui";

const LEVELS = ["V", "D", "I", "W", "E", "F"];
const ORDER: Record<string, number> = { V: 0, D: 1, I: 2, W: 3, E: 4, F: 5 };
const MAX_LINES = 5000;

function lineLevel(line: string): string {
  const token = line.trim().split(/\s+/)[4];
  return token && token in ORDER ? token : "V";
}

export default function LogcatViewer({ serial }: { serial: string }) {
  const [lines, setLines] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [level, setLevel] = useState("V");
  const [text, setText] = useState("");
  const [filterSpec, setFilterSpec] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const pausedRef = useRef(false);
  const bottom = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    return () => {
      ws.current?.close();
      ws.current = null;
    };
  }, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [lines]);

  function start() {
    if (!serial) return;
    ws.current?.close();
    setError(null);
    const socket = new WebSocket(
      wsUrl("/api/logcat", { serial, filter: filterSpec.trim(), clear: "1" }),
    );
    ws.current = socket;
    setRunning(true);
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data) as {
        type: string;
        data?: string;
        detail?: string;
      };
      if (message.type === "line" && message.data) {
        if (pausedRef.current) return;
        setLines((prev) => {
          const next = prev.concat(message.data as string);
          return next.length > MAX_LINES ? next.slice(next.length - MAX_LINES) : next;
        });
      } else if (message.type === "error") {
        setError(message.detail ?? "logcat error");
      } else if (message.type === "exit") {
        setRunning(false);
      }
    };
    socket.onclose = () => setRunning(false);
  }

  function stop() {
    ws.current?.close();
    ws.current = null;
    setRunning(false);
  }

  function exportLog() {
    const blob = new Blob([lines.join("\n")], { type: "text/plain" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `logcat-${serial}-${Date.now()}.txt`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  const visible = useMemo(() => {
    const minimum = ORDER[level] ?? 0;
    const needle = text.toLowerCase();
    return lines.filter(
      (line) => (ORDER[lineLevel(line)] ?? 0) >= minimum && (!needle || line.toLowerCase().includes(needle)),
    );
  }, [lines, level, text]);

  return (
    <Card
      title="Logcat"
      right={
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Badge color={running ? "green" : undefined}>{running ? "streaming" : "stopped"}</Badge>
          <Badge>{lines.length} lines</Badge>
          {running ? (
            <Button variant="danger" onClick={stop}>
              Stop
            </Button>
          ) : (
            <Button variant="primary" onClick={start} disabled={!serial}>
              Start
            </Button>
          )}
          <Button variant={paused ? "primary" : "default"} onClick={() => setPaused((value) => !value)}>
            {paused ? "Resume" : "Pause"}
          </Button>
          <Button variant="ghost" onClick={() => setLines([])}>
            Clear
          </Button>
          <Button variant="ghost" onClick={exportLog} disabled={!lines.length}>
            Export
          </Button>
        </div>
      }
    >
      <div style={{ display: "flex", gap: 10, marginBottom: 10, alignItems: "center", flexWrap: "wrap" }}>
        <Field label="Text filter" value={text} onChange={setText} placeholder="substring..." width={220} />
        <Field
          label="adb filter spec (optional)"
          value={filterSpec}
          onChange={setFilterSpec}
          placeholder="e.g. ActivityManager:I *:S"
          width={280}
        />
        <label style={{ display: "flex", flexDirection: "column", gap: 4, color: "var(--muted)", fontSize: 12 }}>
          Min level
          <select
            value={level}
            onChange={(event) => setLevel(event.target.value)}
            aria-label="Minimum log level"
            style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "10px 12px", minHeight: 44, color: "var(--text)" }}
          >
            {LEVELS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        {error && <span style={{ color: "var(--danger)" }}>{error}</span>}
      </div>

      <pre
        style={{
          background: "var(--bg)",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius)",
          padding: 12,
          height: "calc(100vh - 340px)",
          overflow: "auto",
          margin: 0,
          whiteSpace: "pre-wrap",
          wordBreak: "break-all",
        }}
      >
        {visible.map((line, index) => {
          const levelChar = lineLevel(line);
          const color =
            levelChar === "E" || levelChar === "F"
              ? "var(--danger)"
              : levelChar === "W"
                ? "var(--warn)"
                : levelChar === "I"
                  ? "var(--accent)"
                  : levelChar === "D"
                    ? "var(--accent-2)"
                    : "var(--muted)";
          return (
            <div key={index} style={{ color }}>
              {line}
            </div>
          );
        })}
        {!visible.length && (
          <span style={{ color: "var(--muted)" }}>
            {serial ? "Start logcat to stream device logs..." : "Connect a device first"}
          </span>
        )}
        <div ref={bottom} />
      </pre>
    </Card>
  );
}
