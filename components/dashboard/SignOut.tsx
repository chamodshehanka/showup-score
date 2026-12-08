"use client";

export default function SignOut() {
  async function go() {
    await fetch("/api/session", { method: "DELETE" }).catch(() => {});
    window.location.assign("/dashboard/sign-in");
  }
  return <button className="btn ghost dash-signout" onClick={go}>Sign out</button>;
}
