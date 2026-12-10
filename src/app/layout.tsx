import type { Metadata, Viewport } from "next";
import Manager from "@/components/manager";
import "./globals.css";

export const metadata: Metadata = {
  title: "Inside Out · Manager",
  description: "Không gian vận hành của Inside Out",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/favicon.png",
    apple: "/icons/icon-192.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Inside Out",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0B0C0E",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <Manager />
        {children}
      </body>
    </html>
  );
}
