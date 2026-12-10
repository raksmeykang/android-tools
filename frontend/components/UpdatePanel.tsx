"use client";

/* Hallmark · component: update-panel · genre: modern-minimal · theme: tokens-vars
 * states: default · hover · focus · active · disabled · loading · error · success
 * contrast: pass (text-on-panel AA, accent focus 3:1)
 */

import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/api";
import { Button, Card, ErrorBox, KV, PromptDialog } from "@/lib/ui";

type CheckResult = {
  localSha: string | null;
  remoteSha: string | null;
  upToDate: boolean | null;
  branch: string;
  remoteUrl: string;
};

type ApplyResult = {
  ok: boolean;
  oldSha: string | null;
  newSha: string | null;
  remoteSha: string | null;
  upToDate: boolean | null;
  branch: string;
  remoteUrl: string;
};

function short(sha: string | null): string {
  if (!sha) return "unknown";
  return sha.slice(0, 7);
}

export default function UpdatePanel() {
  const [status, setStatus] = useState<CheckResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const check = useCallback(async () => {
    setChecking(true);
    setError(null);
    try {
      const data = await api<CheckResult>("/api/update/check");
      setStatus(data);
      if (data.upToDate === true) {
        setNotice("Already up to date.");
      } else {
        setNotice(null);
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void check();
  }, [check]);

  async function applyUpdate(phrase: string) {
    setPromptOpen(false);
    if (phrase !== "UPDATE") return;
    setApplying(true);
    setError(null);
    setNotice(null);
    try {
      const data = await api<ApplyResult>("/api/update/apply", {
        method: "POST",
        body: JSON.stringify({ confirm: phrase }),
      });
      setStatus({
        localSha: data.newSha,
        remoteSha: data.remoteSha,
        upToDate: data.upToDate,
        branch: data.branch,
        remoteUrl: data.remoteUrl,
      });
      setNotice(`Updated to ${short(data.newSha)}.`);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setApplying(false);
    }
  }

  const upToDate = status?.upToDate === true;
  const busy = checking || applying;

  return (
    <>
      <style>{`
        /* Hallmark · component: update-panel layout · tokens only, no hex */
        .atools-update__rows { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
        .atools-update__actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
        .atools-update__note { color: var(--muted); font-size: 12px; margin: 8px 0 0; }
        .atools-update__ok { color: var(--text); font-size: 13px; margin: 8px 0 0; border: 1px solid var(--border); background: var(--panel-2); border-radius: var(--radius); padding: 8px 10px; }
        .atools-update__status { font-size: 13px; }
      `}</style>
      <Card
        title="Software update"
        right={
          <Button variant="ghost" onClick={() => void check()} disabled={busy} title="Re-check remote main">
            {checking ? "Checking…" : "Check"}
          </Button>
        }
      >
        <ErrorBox error={error} onClose={() => setError(null)} />
        <div className="atools-update__rows" aria-live="polite" aria-busy={busy}>
          <KV k="Status" v={
            <span className="atools-update__status">
              {checking ? "Checking…" : applying ? "Applying…" : upToDate ? "Up to date" : status ? "Update available" : "Not checked yet"}
            </span>
          } />
          <KV k="Local" v={status ? short(status.localSha) : "-"} />
          <KV k="Remote" v={status ? short(status.remoteSha) : "-"} />
          <KV k="Branch" v={status?.branch ?? "main"} />
        </div>
        <div className="atools-update__actions">
          <Button onClick={() => void check()} disabled={busy}>
            {checking ? "Checking…" : "Check for updates"}
          </Button>
          <Button variant="primary" onClick={() => setPromptOpen(true)} disabled={busy || upToDate} title={upToDate ? "Already up to date" : "Fast-forward to remote main"}>
            {applying ? "Updating…" : "Update"}
          </Button>
        </div>
        {notice && !error && <p className="atools-update__ok">{notice}</p>}
        <p className="atools-update__note">
          Check compares local HEAD with remote main. Update fast-forwards only on a clean worktree.
        </p>
      </Card>
      {promptOpen && (
        <PromptDialog
          title="Apply update?"
          body="Type UPDATE to fast-forward to remote main. Refused when the worktree is dirty or not on main."
          placeholder="Type UPDATE to confirm"
          confirmLabel="Update"
          onCancel={() => setPromptOpen(false)}
          onConfirm={(phrase) => void applyUpdate(phrase)}
        />
      )}
    </>
  );
}
