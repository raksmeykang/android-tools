"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { wsUrl } from "@/lib/api";
import { Badge, Button, Card, Field } from "@/lib/ui";

const MAX_OUTPUT = 400_000;

export default function Terminal({ serial }: { serial: string }) {
  const [output, setOutput] = useState("");
  const [command, setCommand] = useState("");
  const [connected, setConnected] = useState(false);
  const [hint, setHint] = useState("");
  const ws = useRef<WebSocket | null>(null);
  const bottom = useRef<HTMLDivElement | null>(null);

  const connect = useCallback(() => {
    if (!serial) return;
    ws.current?.close();
    setOutput("");
    setConnected(false);
    const socket = new WebSocket(wsUrl("/api/shell", { serial }));
    ws.current = socket;
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data) as {
        type: string;
        data?: string;
        hint?: string;
        detail?: string;
      };
      if (message.type === "ready") {
        setConnected(true);
        setHint(message.hint ?? "");
      } else if (message.type === "output" && message.data) {
        setOutput((prev) => {
          const next = prev + message.data;
          return next.length > MAX_OUTPUT ? next.slice(next.length - MAX_OUTPUT) : next;
        });
      } else if (message.type === "error") {
        setOutput((prev) => `${prev}\n[error] ${message.detail ?? "unknown"}\n`);
      } else if (message.type === "exit") {
        setConnected(false);
      }
    };
    socket.onclose = () => setConnected(false);
  }, [serial]);

  useEffect(() => {
    connect();
    return () => {
      ws.current?.close();
      ws.current = null;
    };
  }, [connect]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [output]);

  function send(text?: string) {
    const line = text ?? command;
    if (!line.trim() || ws.current?.readyState !== WebSocket.OPEN) return;
    setOutput((prev) => `${prev}${line}\n`);
    ws.current.send(JSON.stringify({ type: "input", data: `${line}\n` }));
    if (text === undefined) setCommand("");
  }

  return (
    <Card
      title="Shell"
      right={
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Badge color={connected ? "green" : undefined}>{connected ? "connected" : "disconnected"}</Badge>
          <Button variant="ghost" onClick={connect} disabled={!serial}>
            Reconnect
          </Button>
          <Button variant="ghost" onClick={() => setOutput("")}>
            Clear
          </Button>
        </div>
      }
    >
      {hint && <div style={{ color: "var(--muted)", fontSize: 12, marginBottom: 8 }}>{hint}</div>}
      <pre
        style={{
          background: "var(--bg)",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius)",
          padding: 12,
          height: "calc(100vh - 380px)",
          overflow: "auto",
          margin: 0,
          whiteSpace: "pre-wrap",
          wordBreak: "break-all",
        }}
      >
        {output || (serial ? "Connecting to device shell..." : "Connect a device first")}
        <div ref={bottom} />
      </pre>
      <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "flex-end" }}>
        <Field
          label={connected ? "Command (persists cwd between commands)" : "Waiting for connection"}
          value={command}
          onChange={setCommand}
          placeholder="ls /sdcard"
          width="100%"
          onEnter={() => send()}
        />
        <Button variant="primary" onClick={() => send()} disabled={!connected}>
          Run
        </Button>
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
        {["ls /sdcard", "getprop | head", "dumpsys battery", "top -n 1 -b", "df -h", "pm list packages -3"].map((quick) => (
          <Button key={quick} variant="ghost" onClick={() => send(quick)} disabled={!connected}>
            {quick}
          </Button>
        ))}
      </div>
    </Card>
  );
}
