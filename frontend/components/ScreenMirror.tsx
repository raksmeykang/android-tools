"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorText, wsUrl } from "@/lib/api";
import { Badge, Button, Card, ErrorBox, Field } from "@/lib/ui";

type Frame = { src: string; width: number; height: number };

const KEYS: { label: string; keycode: number }[] = [
  { label: "Back", keycode: 4 },
  { label: "Home", keycode: 3 },
  { label: "Recents", keycode: 187 },
  { label: "Power", keycode: 26 },
  { label: "Vol +", keycode: 24 },
  { label: "Vol -", keycode: 25 },
  { label: "Enter", keycode: 66 },
];

export default function ScreenMirror({ serial }: { serial: string }) {
  const [frame, setFrame] = useState<Frame | null>(null);
  const [fps, setFps] = useState("3");
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [live, setLive] = useState(false);
  const ws = useRef<WebSocket | null>(null);
  const image = useRef<HTMLImageElement | null>(null);

  const start = useCallback(() => {
    if (!serial) return;
    ws.current?.close();
    setError(null);
    setFrame(null);
    const socket = new WebSocket(wsUrl("/api/screen", { serial, fps }));
    ws.current = socket;
    setLive(true);
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data) as {
        type: string;
        data?: string;
        width?: number | null;
        height?: number | null;
        detail?: string;
      };
      if (message.type === "frame" && message.data) {
        setFrame({
          src: `data:image/png;base64,${message.data}`,
          width: message.width ?? 0,
          height: message.height ?? 0,
        });
      } else if (message.type === "error") {
        setError(message.detail ?? "screen capture error");
        setLive(false);
      }
    };
    socket.onclose = () => setLive(false);
  }, [serial, fps]);

  useEffect(() => {
    start();
    return () => {
      ws.current?.close();
      ws.current = null;
    };
  }, [start]);

  async function tap(event: React.MouseEvent<HTMLImageElement>) {
    const element = image.current;
    if (!element || !frame?.width || !frame.height) return;
    const rect = element.getBoundingClientRect();
    const x = Math.round(((event.clientX - rect.left) / rect.width) * frame.width);
    const y = Math.round(((event.clientY - rect.top) / rect.height) * frame.height);
    try {
      await api(`/api/devices/${encodeURIComponent(serial)}/input`, {
        method: "POST",
        body: JSON.stringify({ action: "tap", x, y }),
      });
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function key(keycode: number) {
    try {
      await api(`/api/devices/${encodeURIComponent(serial)}/input`, {
        method: "POST",
        body: JSON.stringify({ action: "key", keycode }),
      });
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function sendText() {
    if (!text) return;
    try {
      await api(`/api/devices/${encodeURIComponent(serial)}/input`, {
        method: "POST",
        body: JSON.stringify({ action: "text", text }),
      });
      setText("");
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <Card
      title="Screen"
      right={
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Badge color={live ? "green" : undefined}>{live ? `${fps} fps` : "stopped"}</Badge>
          <select
            value={fps}
            onChange={(event) => setFps(event.target.value)}
            aria-label="Frames per second"
            style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "10px 12px", minHeight: 44, color: "var(--text)" }}
          >
            {["1", "2", "3", "5", "8", "10"].map((value) => (
              <option key={value} value={value}>
                {value} fps
              </option>
            ))}
          </select>
          <Button variant="ghost" onClick={start} disabled={!serial}>
            Restart
          </Button>
        </div>
      }
    >
      <ErrorBox error={error} onClose={() => setError(null)} />
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div
          style={{
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--panel)",
            minWidth: 240,
            minHeight: 320,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 6,
          }}
        >
          {frame ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={image}
              src={frame.src}
              alt="device screen"
              onClick={(event) => void tap(event)}
              style={{ maxHeight: "calc(100vh - 260px)", maxWidth: 420, cursor: "crosshair", borderRadius: 4 }}
            />
          ) : (
            <span style={{ color: "var(--muted)", padding: 40 }}>
              {serial ? "Waiting for frames..." : "Connect a device first"}
            </span>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 260 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", maxWidth: 300 }}>
            {KEYS.map((entry) => (
              <Button key={entry.label} onClick={() => void key(entry.keycode)} disabled={!serial}>
                {entry.label}
              </Button>
            ))}
            <Button
              onClick={() =>
                void api(`/api/devices/${encodeURIComponent(serial)}/input`, {
                  method: "POST",
                  body: JSON.stringify({ action: "wake" }),
                }).catch((err) => setError(errorText(err)))
              }
              disabled={!serial}
            >
              Wake
            </Button>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
            <Field label="Type text" value={text} onChange={setText} placeholder="hello" width={180} onEnter={() => void sendText()} />
            <Button onClick={() => void sendText()} disabled={!serial}>
              Send
            </Button>
          </div>
          <div style={{ color: "var(--muted)", fontSize: 12 }}>
            Click the screen image to tap. Mirroring polls screenshots (screencap), so latency is
            higher than scrcpy; install scrcpy for low-latency mirroring.
          </div>
        </div>
      </div>
    </Card>
  );
}
