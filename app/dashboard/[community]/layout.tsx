import Link from "next/link";
import type { ReactNode } from "react";
import SignOut from "@/components/dashboard/SignOut";
import { requireCommunity } from "../session";

const TABS = [
  { href: "", label: "Overview" },
  { href: "/score", label: "Score a list" },
  { href: "/import", label: "Record an event" },
  { href: "/requests", label: "Requests" },
  { href: "/keys", label: "Keys" },
];

export default async function CommunityLayout({ children, params }: { children: ReactNode; params: Promise<{ community: string }> }) {
  const { community } = await params;
  const admin = await requireCommunity(community);
  const base = `/dashboard/${community}`;
  return (
    <>
      <header className="wrap dash-top">
        <div className="dash-who">
          <span className="kicker">ShowUp Score</span>
          <strong>{community}</strong>
          {admin.communities.length > 1 && (
            <span className="dash-switch">
              {admin.communities.filter((c) => c !== community).map((c) => <Link key={c} href={`/dashboard/${c}`}>{c}</Link>)}
            </span>
          )}
        </div>
        <nav className="dash-tabs" aria-label="Dashboard">
          {TABS.map((t) => <Link key={t.label} href={`${base}${t.href}`}>{t.label}</Link>)}
        </nav>
        <SignOut />
      </header>
      <main className="wrap dash-main">{children}</main>
    </>
  );
}
