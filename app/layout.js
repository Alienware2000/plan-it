import { Figtree, Newsreader } from "next/font/google";
import "./globals.css";

// Two typefaces (see DESIGN.md): Newsreader italic for big headings,
// Figtree for everything else.
const display = Newsreader({ variable: "--font-display", subsets: ["latin"], style: "italic", weight: ["400", "500"] });
const text = Figtree({ variable: "--font-text", subsets: ["latin"] });

export const metadata = {
  title: "Plan-It",
  description: "Turn the group chat's trip ideas into a plan everyone voted for.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#FFFCF7",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`}>
      <body>{children}</body>
    </html>
  );
}
