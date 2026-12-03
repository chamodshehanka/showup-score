import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Big_Shoulders, JetBrains_Mono, Public_Sans } from "next/font/google";
import "./globals.css";

const display = Big_Shoulders({ subsets: ["latin"], weight: ["600", "800", "900"], variable: "--font-display", adjustFontFallback: false });
const body = Public_Sans({ subsets: ["latin"], weight: ["400", "600", "700"], style: ["normal", "italic"], variable: "--font-body" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "ShowUp Score",
  description: "An open-source attendance score for community events. REST API and MCP server for organizers and their agents.",
};

// Applies the saved theme before first paint so there is no flash.
const themeBootstrap = `try{var t=localStorage.getItem("showup-theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
