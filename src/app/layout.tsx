import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PIT — Patent Intelligence & Tracking",
  description:
    "PIT (Patent Intelligence & Tracking): European patent opposition and appeal proceedings from the European Patent Register, on a horizontal timeline.",
  applicationName: "PIT",
};

export const viewport: Viewport = {
  themeColor: "#FFFFFF",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white antialiased">{children}</body>
    </html>
  );
}
