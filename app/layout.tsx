import type { Metadata, Viewport } from "next";
import { Old_Standard_TT, Source_Sans_3 } from "next/font/google";
import "./globals.css";

const plate = Old_Standard_TT({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--plate" });
const text = Source_Sans_3({ subsets: ["latin"], variable: "--text" });

export const metadata: Metadata = {
  title: "Palpate: take anatomy apart with your hands",
  description: "Rotate, separate and slice 3D organs with hand gestures or a mouse. For medical students.",
};

export const viewport: Viewport = { themeColor: "#e9eeef" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plate.variable} ${text.variable}`}>
      <body>{children}</body>
    </html>
  );
}
