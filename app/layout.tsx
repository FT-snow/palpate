import type { Metadata, Viewport } from "next";
import { Old_Standard_TT, Source_Sans_3 } from "next/font/google";
import "./globals.css";

const plate = Old_Standard_TT({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--plate" });
const text = Source_Sans_3({ subsets: ["latin"], variable: "--text" });

export const metadata: Metadata = {
  metadataBase: new URL("https://palpate.vercel.app"),
  title: "Palpate: take anatomy apart with your hands",
  description: "AI rebuilds a patient's organ from a CT scan and lets you turn it, slice it and pull it apart with your hands. A project by snow.",
  authors: [{ name: "snow" }],
  openGraph: { type: "website", url: "/", siteName: "Palpate" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#e9eeef" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plate.variable} ${text.variable}`}>
      <body>{children}</body>
    </html>
  );
}
