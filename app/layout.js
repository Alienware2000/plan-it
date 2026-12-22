import { DM_Sans, League_Spartan, Zilla_Slab } from "next/font/google";
import "./globals.css";
// One stylesheet per area of the app, loaded after the shared one above.
import "./styles/plan.css";    // the plan: calendar, stop details, travel chips, custom events
import "./styles/people.css";  // sign in, "Your trips", the People view, the group chat, phone layout
import "./styles/export.css";  // the Export menu, PDF and video
import "./styles/privacy.css"; // the privacy page and the links to it
import "./styles/polish.css";  // finishing touches: menus, home page buttons, lined-up rows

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
