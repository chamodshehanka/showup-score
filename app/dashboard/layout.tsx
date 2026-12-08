import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./dashboard.css";

export const metadata: Metadata = {
  title: "Dashboard · ShowUp Score",
  robots: { index: false, follow: false },
};

export default function DashboardShell({ children }: { children: ReactNode }) {
  return <div className="dash">{children}</div>;
}
