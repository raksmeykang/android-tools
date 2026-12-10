"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, apiBase, DeviceInfo, errorText, getToken } from "@/lib/api";
import { Badge, Button, Card, Empty, ErrorBox, Field, KV } from "@/lib/ui";

type Tools = {
  adb: string | null;
  fastboot: string | null;
  scrcpy: string | null;
  apktool: string | null;
  zipalign: string | null;
  apksigner: string | null;
  allowShell: boolean;
  allowDangerous: boolean;
};

type FastbootDevice = { serial: string; mode: string };

async function fetchObjectUrl(path: string): Promise<string> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers["X-Auth-Token"] = token;
  const response = await fetch(`${apiBase()}${path}`, { headers, cache: "no-store" });
  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const body = (await response.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  return URL.createObjectURL(await response.blob());
}

export default function SystemPanel({ serial }: { serial: string }) {
  const [info, setInfo] = useState<DeviceInfo | null>(null);
  const [tools, setTools] = useState<Tools | null>(null);
  const [fastbootDevices, setFastbootDevices] = useState<FastbootDevice[] | null>(null);
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [partition, setPartition] = useState("boot");
  const flashInput = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    if (!serial) {
      setInfo(null);
      return;
    }
    setError(null);
    try {
      setInfo(await api<DeviceInfo>(`/api/system/info?serial=${encodeURIComponent(serial)}`));
    } catch (err) {
      setError(errorText(err));
    }
  }, [serial]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void api<Tools>("/api/system/tools")
      .then(setTools)
      .catch(() => setTools(null));
  }, []);

  useEffect(() => {
    return () => {
      if (screenshot) URL.revokeObjectURL(screenshot);
    };
  }, [screenshot]);

  async function run(task: () => Promise<{ output?: string } | void>) {
    setError(null);
    setMessage(null);
    try {
      const result = await task();
      if (result && "output" in result && result.output) setMessage(result.output);
    } catch (err) {
      setError(errorText(err));
    }
  }

  function reboot(mode: "system" | "recovery" | "bootloader") {
    if (mode !== "system" && !window.confirm(`Reboot ${mode}?`)) return;
    void run(() =>
      api(`/api/devices/${encodeURIComponent(serial)}/reboot`, {
        method: "POST",
        body: JSON.stringify({ mode }),
      }),
    );
  }

  async function grabScreenshot() {
    setError(null);
    try {
      const url = await fetchObjectUrl(`/api/devices/${encodeURIComponent(serial)}/screenshot`);
      if (screenshot) URL.revokeObjectURL(screenshot);
      setScreenshot(url);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function checkFastboot() {
    setError(null);
    try {
      const data = await api<{ devices: FastbootDevice[] }>("/api/system/fastboot");
      setFastbootDevices(data.devices);
    } catch (err) {
      setError(errorText(err));
    }
  }

  const props = info?.props ?? {};

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 12 }}>
      <ErrorBox error={error} onClose={() => setError(null)} />
      {message && (
        <pre style={{ gridColumn: "1 / -1", background: "#0e1320", padding: 10, borderRadius: 8, overflow: "auto" }}>
          {message}
        </pre>
      )}

      <Card
        title="Device"
        right={
          <div style={{ display: "flex", gap: 6 }}>
            <Button variant="ghost" onClick={() => void load()} disabled={!serial}>
              Reload
            </Button>
            <Button onClick={grabScreenshot} disabled={!serial}>
              Screenshot
            </Button>
          </div>
        }
      >
        {info ? (
          <div>
            <KV k="Manufacturer" v={props["ro.product.manufacturer"]} />
            <KV k="Model" v={props["ro.product.model"]} />
            <KV k="Device" v={props["ro.product.device"]} />
            <KV k="Android" v={`${props["ro.build.version.release"]} (SDK ${props["ro.build.version.sdk"]})`} />
            <KV k="Build" v={props["ro.build.display.id"]} />
            <KV k="Screen" v={info.screen ? `${info.screen.width}x${info.screen.height} @ ${info.screen.density ?? "?"} dpi` : "-"} />
            <KV k="Root" v={info.root.isRoot ? `yes (${info.root.suBinary ?? "su"})` : `no (uid ${info.root.uid})`} />
            <KV k="Battery" v={`${info.battery.level ?? "?"}% · ${info.battery.temperatureC ?? "?"} °C`} />
          </div>
        ) : (
          <Empty>{serial ? "loading..." : "Connect a device first"}</Empty>
        )}
        {screenshot && (
          <div style={{ marginTop: 10 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={screenshot} alt="screenshot" style={{ width: "100%", borderRadius: 8, border: "1px solid var(--border)" }} />
            <a href={screenshot} download={`screenshot-${serial}.png`} style={{ fontSize: 12 }}>
              Save screenshot
            </a>
          </div>
        )}
      </Card>

      <Card title="Actions">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Button onClick={() => reboot("system")} disabled={!serial}>
            Reboot
          </Button>
          <Button onClick={() => reboot("recovery")} disabled={!serial}>
            Recovery
          </Button>
          <Button variant="danger" onClick={() => reboot("bootloader")} disabled={!serial}>
            Bootloader
          </Button>
        </div>
        <h4 style={{ marginTop: 14 }}>Bootloader</h4>
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <Button onClick={() => void checkFastboot()}>Scan fastboot</Button>
          <Button
            variant="danger"
            onClick={() => {
              const phrase = window.prompt('Type UNLOCK to attempt bootloader unlock.\nThis ERASES all device data on most devices.');
              if (phrase !== "UNLOCK") return;
              void run(() =>
                api("/api/system/fastboot/unlock", {
                  method: "POST",
                  body: JSON.stringify({ confirm: phrase }),
                }),
              );
            }}
          >
            Unlock bootloader
          </Button>
        </div>
        {fastbootDevices && (
          <div style={{ marginTop: 8, fontSize: 12, color: "var(--muted)" }}>
            {fastbootDevices.length
              ? fastbootDevices.map((device) => `${device.serial} (${device.mode})`).join(", ")
              : "No fastboot devices found. Reboot to bootloader first."}
          </div>
        )}

        <h4 style={{ marginTop: 14 }}>Flash partition</h4>
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <Field label="Partition" value={partition} onChange={setPartition} width={120} />
          <input ref={flashInput} type="file" style={{ display: "none" }} onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            const phrase = window.prompt(`Type FLASH to write ${file.name} to ${partition}.\nA wrong image can brick the device.`);
            if (phrase !== "FLASH") return;
            const form = new FormData();
            form.append("image", file);
            form.append("partition", partition);
            form.append("confirm", phrase);
            void run(() =>
              api("/api/system/fastboot/flash", { method: "POST", body: form }),
            );
          }} />
          <Button variant="danger" onClick={() => flashInput.current?.click()}>
            Choose image...
          </Button>
        </div>

        <h4 style={{ marginTop: 14 }}>Root</h4>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Button
            variant="danger"
            disabled={!serial}
            onClick={() => {
              const phrase = window.prompt("Type ROOT to run `adb root`.\nOnly works on debuggable/userdebug builds.");
              if (phrase !== "ROOT") return;
              void run(() =>
                api(`/api/system/root?serial=${encodeURIComponent(serial)}`, {
                  method: "POST",
                  body: JSON.stringify({ confirm: phrase }),
                }),
              );
            }}
          >
            adb root / restart daemon
          </Button>
        </div>
        <p style={{ color: "var(--muted)", fontSize: 12 }}>
          Root, bootloader unlock and flashing require the backend to run with
          ATOOLS_ALLOW_DANGEROUS=1, plus a confirmation phrase. Unlocking wipes data on most
          devices and may void the warranty.
        </p>
      </Card>

      <Card title="Host tools">
        {tools ? (
          <div>
            <KV k="adb" v={tools.adb ? <Badge color="#37c6a2">{tools.adb}</Badge> : <Badge color="#ff5d6c">not found</Badge>} />
            <KV k="fastboot" v={tools.fastboot ? <Badge color="#37c6a2">{tools.fastboot}</Badge> : <Badge color="#f5b544">not found</Badge>} />
            <KV k="scrcpy" v={tools.scrcpy ?? "not found"} />
            <KV k="apktool" v={tools.apktool ?? "not found"} />
            <KV k="zipalign" v={tools.zipalign ?? "not found"} />
            <KV k="apksigner" v={tools.apksigner ?? "not found"} />
            <KV k="Shell" v={tools.allowShell ? "enabled" : "disabled"} />
            <KV k="Dangerous ops" v={tools.allowDangerous ? <Badge color="#ff5d6c">enabled</Badge> : <Badge>disabled</Badge>} />
          </div>
        ) : (
          <Empty>loading...</Empty>
        )}
        <p style={{ color: "var(--muted)", fontSize: 12 }}>
          APK patching (apktool/zipalign/apksigner) is planned as a plugin; the binaries above are
          detected when present.
        </p>
      </Card>
    </div>
  );
}
