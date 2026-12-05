import { Oswald, Inter, JetBrains_Mono, Source_Serif_4 } from "next/font/google";

// Font loaders must live in module scope; shared by every root layout.
export const display = Oswald({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
});
export const body = Inter({ subsets: ["latin"], variable: "--font-body" });
// Only the "lane" theme uses the monospace font: don't preload it for everyone.
export const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", preload: false });
// Serif used only by the "broadsheet" theme (it remaps --font-display and
// --font-body to this variable in app/broadsheet.css).
export const broadsheet = Source_Serif_4({
  subsets: ["latin"],
  weight: ["400", "600"],
  style: ["normal", "italic"],
  variable: "--font-broadsheet",
});
