import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";

import { AppHeader } from "@/components/chrome/app-header";
import { ThemeProvider } from "@/components/theme/theme-provider";

import "./globals.css";

const interSans = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Ridgeline Health · CareOps Workbench",
  description: "Clinician workbench for AI-assisted patient outreach calls.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${interSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <head>
        {/* Render-blocking pre-hydration script avoids a flash of incorrect theme.
            Kept as a static asset so React 19 treats it as a script resource
            (inline <script> tags in components trigger a warning). */}
        <script src="/theme-init.js" />
      </head>
      <body className="min-h-full bg-background text-foreground">
        <ThemeProvider>
          <div className="flex h-screen flex-col">
            <AppHeader />
            <div className="flex-1 overflow-hidden">{children}</div>
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
