"use client";

import { useState } from "react";
import { getApps, initializeApp } from "@firebase/app";
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithPopup, signOut } from "@firebase/auth";

interface Config { apiKey: string; authDomain: string; projectId: string }

const MESSAGES: Record<string, string> = {
  not_an_organizer: "This Google account is not set up as an organizer. Ask your maintainer to add it.",
  stale_token: "Sign-in took too long. Please try again.",
  invalid_token: "Google sign-in could not be verified. Please try again.",
};

export default function SignIn({ config, emulatorUrl }: { config: Config; emulatorUrl?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const configured = !!(config.apiKey && config.authDomain && config.projectId);

  async function go() {
    setBusy(true);
    setError(null);
    try {
      const app = getApps()[0] ?? initializeApp(config);
      const auth = getAuth(app);
      if (emulatorUrl && !(auth as { emulatorConfig?: unknown }).emulatorConfig) connectAuthEmulator(auth, emulatorUrl, { disableWarnings: true });
      const cred = await signInWithPopup(auth, new GoogleAuthProvider());
      const idToken = await cred.user.getIdToken();
      const res = await fetch("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken }) });
      // the browser keeps no Firebase session; the server cookie is the session
      await signOut(auth);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(MESSAGES[body.error] ?? "Sign-in failed. Please try again.");
        return;
      }
      window.location.assign(`/dashboard/${body.communities[0]}`);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") setError("Sign-in failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!configured) return <p className="dash-error">Sign-in is not configured on this server yet (NEXT_PUBLIC_FIREBASE_* settings).</p>;
  return (
    <div>
      <button className="btn primary" onClick={go} disabled={busy}>{busy ? "Signing in…" : "Sign in with Google"}</button>
      {error && <p className="dash-error" role="alert">{error}</p>}
    </div>
  );
}
