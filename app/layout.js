import { Inter } from "next/font/google";
import "./globals.css";

// One typeface, the same as the team's slides: Inter. Headings use it in bold.
const text = Inter({ variable: "--font-text", subsets: ["latin"] });

export const metadata = {
  title: "PLAN-IT",
  description: "Turn the group chat's trip ideas into a plan everyone voted for.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#F6F6F2",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={text.variable}>
      <body>{children}</body>
    </html>
  );
}
