import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Android Tools",
  description: "Cross-platform ADB / fastboot control panel",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
