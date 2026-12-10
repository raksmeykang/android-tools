export type Device = {
  serial: string;
  state: string;
  model?: string | null;
  product?: string | null;
  device?: string | null;
  transport_id?: string | null;
  connection?: string;
};

export type DeviceList = {
  available: boolean;
  adb_path?: string | null;
  devices: Device[];
  hint?: string;
};

export type PackageRow = {
  package: string;
  apk: string;
  system: boolean;
  disabled: boolean;
};

export type PackageDetail = {
  package: string;
  serial: string;
  versionName: string | null;
  versionCode: string | null;
  minSdk: string | null;
  targetSdk: string | null;
  installTimes: string[];
  dataDir: string | null;
  uid: string | null;
  permissions: { name: string; granted: boolean }[];
};

export type FileEntry = {
  name: string;
  path: string;
  type: "dir" | "file" | "link" | "other";
  size: number;
  permissions: string;
  owner: string;
  group: string;
  modified: string;
  linkTarget?: string | null;
};

export type FileListing = {
  serial: string;
  path: string;
  parent: string;
  entries: FileEntry[];
};

export type DeviceInfo = {
  serial: string;
  props: Record<string, string | null>;
  screen: { width: number; height: number; density: number | null } | null;
  memoryKb: Record<string, number>;
  battery: Record<string, string | number | boolean | null>;
  root: { uid: string; suBinary: string | null; isRoot: boolean };
};

export type Metrics = {
  serial: string;
  battery: {
    level?: number;
    voltage?: number;
    temperatureC?: number;
    status?: number;
    health?: number;
    acPowered?: boolean;
    usbPowered?: boolean;
  };
  memory: {
    totalMb: number;
    availableMb: number;
    usedMb: number;
    usedPct: number;
    swapTotalMb?: number;
    swapFreeMb?: number;
  };
  cpu: { totalPct: number; top: { process: string; pid: number; cpuPct: number }[] };
  disk: { mount: string; sizeKb: number; usedKb: number; availKb: number; usedPct: number }[];
  load: (number | string)[];
  uptimeSec: number | null;
};

const DEFAULT_BACKEND = "http://127.0.0.1:8790";
const TOKEN_KEY = "atools.token";

export function getToken(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(TOKEN_KEY) ?? "";
}

export function setToken(token: string): void {
  if (typeof window === "undefined") return;
  if (token) window.localStorage.setItem(TOKEN_KEY, token);
  else window.localStorage.removeItem(TOKEN_KEY);
}

export function apiBase(): string {
  const fromEnv = process.env.NEXT_PUBLIC_API_BASE;
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  if (typeof window === "undefined") return DEFAULT_BACKEND;
  // In `next dev` (port 3000) the backend lives on 8790. When the UI is
  // served by the backend itself, requests are same-origin.
  if (window.location.port === "3000") {
    return `${window.location.protocol}//${window.location.hostname}:8790`;
  }
  return "";
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers ?? {});
  const token = getToken();
  if (token) headers.set("X-Auth-Token", token);
  if (init?.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(`${apiBase()}${path}`, { ...init, headers, cache: "no-store" });
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      /* non-JSON error */
    }
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as T;
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) return (await res.text()) as unknown as T;
  return (await res.json()) as T;
}

export function wsUrl(path: string, params: Record<string, string> = {}): string {
  const base = apiBase() || (typeof window !== "undefined" ? window.location.origin : DEFAULT_BACKEND);
  const url = new URL(path, base || DEFAULT_BACKEND);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const token = getToken();
  if (token) url.searchParams.set("token", token);
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }
  return url.toString();
}

export function authQuery(): string {
  const token = getToken();
  return token ? `&token=${encodeURIComponent(token)}` : "";
}

export function downloadUrl(path: string): string {
  return `${apiBase()}${path}${path.includes("?") ? "&" : "?"}token=${encodeURIComponent(getToken())}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
