"use client";

import React from "react";
import { isTouchDevice } from "@/lib/is-touch";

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
  return (
    <>
      <style>{`
        /* Hallmark · component: button · genre: modern-minimal · theme: tokens-vars
         * states: default · hover · focus · active · disabled
         * contrast: pass (accent-on-bg AA, text-on-panel AA) */
        .atools-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          min-height: 44px;
          min-width: 44px;
          padding: 10px 16px;
          border-radius: var(--radius);
          border: 1px solid var(--border);
          font-weight: 600;
          font-size: 14px;
          line-height: 1.25;
          white-space: nowrap;
          cursor: pointer;
          transition: background-color 160ms ease, border-color 160ms ease,
            color 160ms ease, transform 120ms ease;
          -webkit-tap-highlight-color: transparent;
          touch-action: manipulation;
        }
        .atools-btn--default {
          background: var(--panel);
          border-color: var(--border);
          color: var(--text);
        }
        .atools-btn--primary {
          background: var(--accent);
          border-color: var(--accent);
          color: var(--bg);
        }
        .atools-btn--danger {
          background: color-mix(in srgb, var(--accent) 16%, var(--panel));
          border-color: var(--accent);
          color: var(--text);
        }
        .atools-btn--ghost {
          background: transparent;
          border-color: transparent;
          color: var(--text);
        }
        .atools-btn--default:hover:not(:disabled) {
          background: color-mix(in srgb, var(--panel) 60%, var(--text));
          border-color: var(--text);
        }
        .atools-btn--primary:hover:not(:disabled) {
          background: color-mix(in srgb, var(--accent) 88%, var(--text));
          border-color: color-mix(in srgb, var(--accent) 88%, var(--text));
          color: var(--bg);
        }
        .atools-btn--danger:hover:not(:disabled) {
          background: color-mix(in srgb, var(--accent) 28%, var(--panel));
          border-color: var(--accent);
          color: var(--text);
        }
        .atools-btn--ghost:hover:not(:disabled) {
          background: var(--panel);
          border-color: var(--border);
          color: var(--text);
        }
        .atools-btn:focus-visible {
          outline: 2px solid var(--accent);
          outline-offset: 2px;
        }
        .atools-btn:active:not(:disabled) {
          transform: translateY(1px) scale(0.98);
        }
        .atools-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .atools-btn--primary:disabled {
          background: var(--panel);
          border-color: var(--border);
          color: var(--text);
        }
        @media (prefers-reduced-motion: reduce) {
          .atools-btn {
            transition: none;
          }
          .atools-btn:active:not(:disabled) {
            transform: none;
          }
        }
      `}</style>
      <button
        type={type}
        title={title}
        onClick={onClick}
        disabled={disabled}
        className={`atools-btn atools-btn--${variant}`}
      >
        {children}
      </button>
    </>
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
    <>
      <style>{`
        /* Hallmark · component: card · genre: modern-minimal · theme: tokens-vars
         * states: default (non-interactive container; hover/focus/active/disabled/loading/error/success N/A)
         * contrast: pass (text-on-panel AA, border UI 3:1) */
        .atools-card {
          background: var(--panel);
          border: 1px solid var(--border);
          border-radius: var(--radius);
          color: var(--text);
          padding: 16px;
          min-width: 0;
          max-width: 100%;
          overflow-wrap: anywhere;
        }
        .atools-card__header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 12px;
          min-width: 0;
        }
        .atools-card__title {
          margin: 0;
          font-size: 14px;
          line-height: 1.4;
          font-weight: 600;
          color: var(--text);
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .atools-card__right {
          margin-left: auto;
          flex-shrink: 0;
          min-width: 0;
        }
      `}</style>
      <section className="atools-card" style={style}>
        {(title || right) && (
          <header className="atools-card__header">
            <h3 className="atools-card__title">{title}</h3>
            {right ? <div className="atools-card__right">{right}</div> : null}
          </header>
        )}
        {children}
      </section>
    </>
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
    <>
      <style>{`
        /* Hallmark · component: field · genre: modern-minimal */
        .atools-field { display: inline-flex; flex-direction: column; gap: 6px; min-width: 0; }
        .atools-field__label { color: var(--muted); font-size: 12px; font-weight: 600; }
        .atools-field__input {
          background: var(--bg);
          border: 1px solid var(--border);
          border-radius: var(--radius);
          padding: 10px 12px;
          min-height: 44px;
          color: var(--text);
          outline: none;
          width: 100%;
        }
        .atools-field__input::placeholder { color: var(--muted); }
        .atools-field__input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
      `}</style>
      <label className="atools-field" style={{ width }}>
        {label && <span className="atools-field__label">{label}</span>}
        <input
          type={type}
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && onEnter) onEnter();
          }}
          className="atools-field__input"
        />
      </label>
    </>
  );
}

export function Badge({
  children,
  color,
}: {
  children: React.ReactNode;
  color?: string;
}) {
  const tone = (color ?? "").toLowerCase();
  const mapped =
    tone === "#37c6a2" || tone === "green" ? "var(--accent-2)" :
    tone === "#ff5d6c" || tone === "red" ? "var(--danger)" :
    tone === "#f5b544" || tone === "yellow" ? "var(--warn)" :
    tone.startsWith("#") || tone.startsWith("rgb") ? color :
    "var(--muted)";
  return (
    <>
      <style>{`
        /* Hallmark · component: badge · genre: modern-minimal
         * contrast: pass (text-on-panel AA) */
        .atools-badge {
          display: inline-flex;
          align-items: center;
          font-size: 12px;
          line-height: 1.4;
          font-weight: 600;
          padding: 2px 10px;
          border-radius: 99px;
          border: 1px solid var(--border);
          background: var(--panel-2);
          color: var(--muted);
          white-space: nowrap;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
        }
      `}</style>
      <span className="atools-badge" style={mapped && mapped !== "var(--muted)" ? { borderColor: mapped, color: "var(--text)" } : undefined}>
        {children}
      </span>
    </>
  );
}

export function Bar({ pct, color = "var(--accent)" }: { pct: number; color?: string }) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <>
      <style>{`
        .atools-bar { background: var(--panel-2); border: 1px solid var(--border); border-radius: 99px; height: 10px; overflow: hidden; }
        .atools-bar__fill { height: 100%; }
      `}</style>
      <div className="atools-bar">
        <div className="atools-bar__fill" style={{ width: `${clamped}%`, background: color }} />
      </div>
    </>
  );
}

export function ErrorBox({ error, onClose }: { error: string | null; onClose?: () => void }) {
  if (!error) return null;
  return (
    <>
      <style>{`
        .atools-error { border: 1px solid var(--danger); background: color-mix(in srgb, var(--danger) 12%, var(--panel)); color: var(--text); border-radius: var(--radius); padding: 10px 12px; display: flex; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
        .atools-error__close { background: none; border: 1px solid var(--border); border-radius: 8px; color: inherit; cursor: pointer; min-width: 44px; min-height: 44px; }
        .atools-error__close:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
      `}</style>
      <div className="atools-error" role="alert">
        <span style={{ wordBreak: "break-word" }}>{error}</span>
        {onClose && (
          <button onClick={onClose} className="atools-error__close" aria-label="Dismiss error">
            ×
          </button>
        )}
      </div>
    </>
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

export function ConfirmDialog({
  title,
  body,
  confirmLabel = "Confirm",
  onConfirm,
  onCancel,
}: {
  title: string;
  body?: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [touch, setTouch] = React.useState(false);
  React.useEffect(() => {
    setTouch(isTouchDevice());
  }, []);
  return (
    <>
      <style>{`
        .atools-dialog__backdrop { position: fixed; inset: 0; background: color-mix(in srgb, var(--bg) 60%, transparent); display: flex; align-items: center; justify-content: center; padding: 16px; z-index: 50; }
        .atools-dialog { background: var(--panel); border: 1px solid var(--border); border-radius: var(--radius); padding: 16px; max-width: min(calc(100vw - 32px), 420px); width: 100%; color: var(--text); }
        .atools-dialog__actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 16px; }
      `}</style>
      <div className="atools-dialog__backdrop" role="presentation" onClick={onCancel}>
        <div className="atools-dialog" role="alertdialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
          <h3 style={{ margin: "0 0 8px" }}>{title}</h3>
          {body && <p style={{ margin: "0 0 8px", color: "var(--muted)" }}>{body}</p>}
          <div className="atools-dialog__actions">
            <button className="atools-btn atools-btn--default" onClick={onCancel}>Cancel</button>
            <button className="atools-btn atools-btn--primary" onClick={onConfirm} autoFocus={!touch}>{confirmLabel}</button>
          </div>
        </div>
      </div>
    </>
  );
}

export function PromptDialog({
  title,
  body,
  placeholder,
  confirmLabel = "Confirm",
  onConfirm,
  onCancel,
}: {
  title: string;
  body?: string;
  placeholder?: string;
  confirmLabel?: string;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = React.useState("");
  const [touch, setTouch] = React.useState(false);
  React.useEffect(() => {
    setTouch(isTouchDevice());
  }, []);
  return (
    <>
      <style>{`
        .atools-dialog__backdrop { position: fixed; inset: 0; background: color-mix(in srgb, var(--bg) 60%, transparent); display: flex; align-items: center; justify-content: center; padding: 16px; z-index: 50; }
        .atools-dialog { background: var(--panel); border: 1px solid var(--border); border-radius: var(--radius); padding: 16px; max-width: min(calc(100vw - 32px), 420px); width: 100%; color: var(--text); }
        .atools-dialog__actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 16px; }
      `}</style>
    <div className="atools-dialog__backdrop" role="presentation" onClick={onCancel}>
      <div className="atools-dialog" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: "0 0 8px" }}>{title}</h3>
        {body && <p style={{ margin: "0 0 8px", color: "var(--muted)" }}>{body}</p>}
        <input
          autoFocus={!touch}
          value={value}
          placeholder={placeholder}
          onChange={(e) => setValue(e.target.value)}
          className="atools-field__input"
          style={{ marginTop: 8 }}
        />
        <div className="atools-dialog__actions">
          <button className="atools-btn atools-btn--default" onClick={onCancel}>Cancel</button>
          <button className="atools-btn atools-btn--primary" onClick={() => onConfirm(value)}>{confirmLabel}</button>
        </div>
      </div>
    </div>
    </>
  );
}
