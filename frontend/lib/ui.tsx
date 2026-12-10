"use client";

import React from "react";

export function Button({
  children,
  onClick,
  disabled,
  variant = "default",
  type = "button",
  title,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: "default" | "primary" | "danger" | "ghost";
  type?: "button" | "submit";
  title?: string;
}) {
  const colors: Record<string, React.CSSProperties> = {
    default: { background: "#1f2739", borderColor: "#2e3954" },
    primary: { background: "#2b3f86", borderColor: "#3d55ad" },
    danger: { background: "#4a1d26", borderColor: "#71303c", color: "#ffb3bc" },
    ghost: { background: "transparent", borderColor: "transparent", color: "#9aa3b8" },
  };
  return (
    <button
      type={type}
      title={title}
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: "6px 12px",
        borderRadius: 8,
        border: "1px solid #2e3954",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        whiteSpace: "nowrap",
        ...colors[variant],
      }}
    >
      {children}
    </button>
  );
}

export function Card({
  title,
  children,
  right,
  style,
}: {
  title?: React.ReactNode;
  children: React.ReactNode;
  right?: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <section
      style={{
        background: "var(--panel)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius)",
        padding: 14,
        ...style,
      }}
    >
      {(title || right) && (
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            marginBottom: 10,
          }}
        >
          <h3 style={{ margin: 0, fontSize: 14 }}>{title}</h3>
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

export function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  width,
  onEnter,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  width?: number | string;
  onEnter?: () => void;
}) {
  return (
    <label style={{ display: "inline-flex", flexDirection: "column", gap: 4, width }}>
      {label && <span style={{ color: "var(--muted)", fontSize: 12 }}>{label}</span>}
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && onEnter) onEnter();
        }}
        style={{
          background: "#0e1320",
          border: "1px solid var(--border)",
          borderRadius: 8,
          padding: "6px 10px",
          outline: "none",
        }}
      />
    </label>
  );
}

export function Badge({
  children,
  color = "#8b93a7",
}: {
  children: React.ReactNode;
  color?: string;
}) {
  return (
    <span
      style={{
        fontSize: 11,
        padding: "1px 8px",
        borderRadius: 99,
        border: `1px solid ${color}55`,
        color,
        background: `${color}14`,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </span>
  );
}

export function Bar({ pct, color = "var(--accent)" }: { pct: number; color?: string }) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div style={{ background: "#0e1320", borderRadius: 99, height: 8, overflow: "hidden" }}>
      <div style={{ width: `${clamped}%`, height: "100%", background: color }} />
    </div>
  );
}

export function ErrorBox({ error, onClose }: { error: string | null; onClose?: () => void }) {
  if (!error) return null;
  return (
    <div
      style={{
        border: "1px solid #71303c",
        background: "#2a1218",
        color: "#ffb3bc",
        borderRadius: 8,
        padding: "8px 12px",
        display: "flex",
        justifyContent: "space-between",
        gap: 8,
        marginBottom: 10,
      }}
    >
      <span style={{ wordBreak: "break-word" }}>{error}</span>
      {onClose && (
        <button
          onClick={onClose}
          style={{ background: "none", border: "none", color: "inherit", cursor: "pointer" }}
        >
          x
        </button>
      )}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ color: "var(--muted)", textAlign: "center", padding: "28px 0" }}>{children}</div>
  );
}

export function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 8, padding: "3px 0", fontSize: 13 }}>
      <span style={{ color: "var(--muted)", minWidth: 150 }}>{k}</span>
      <span style={{ wordBreak: "break-all" }}>{v ?? "-"}</span>
    </div>
  );
}
