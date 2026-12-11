import { Bricolage_Grotesque, Instrument_Sans } from "next/font/google";
import "./globals.css";

// Two typefaces: Bricolage Grotesque for names and headings,
// Instrument Sans for everything else.
const display = Bricolage_Grotesque({ variable: "--font-display", subsets: ["latin"] });
const text = Instrument_Sans({ variable: "--font-text", subsets: ["latin"] });

export const metadata = {
  title: "Plan-It",
  description: "Turn the group chat's trip ideas into a plan everyone voted for.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#ffffff",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`}>
      <body>{children}</body>
    </html>
  );
}
