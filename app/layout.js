import { DM_Sans, League_Spartan, Zilla_Slab } from "next/font/google";
import "./globals.css";

// The brand's three typefaces: League Spartan for the logo and big headings,
// DM Sans for everything else, Zilla Slab for the tagline and small labels.
const display = League_Spartan({ variable: "--font-display", subsets: ["latin"], weight: ["700", "800"] });
const text = DM_Sans({ variable: "--font-text", subsets: ["latin"] });
const label = Zilla_Slab({ variable: "--font-label", subsets: ["latin"], weight: ["500"] });

export const metadata = {
  title: "PLAN-IT",
  description: "Take the trip out of the groupchat.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#F0EEE9",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable} ${label.variable}`}>
      <body>{children}</body>
    </html>
  );
}
