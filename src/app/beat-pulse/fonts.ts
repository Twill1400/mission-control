// Fonts for the lyric captions. Each one is served by Next from this app (no
// request to Google at view time) and only downloads when it's first used.
import {
  Anton,
  Archivo_Black,
  Bangers,
  Bebas_Neue,
  Caveat,
  DM_Serif_Display,
  Inter,
  Montserrat,
  Oswald,
  Pacifico,
  Permanent_Marker,
  Playfair_Display,
  Poppins,
  Righteous,
  Roboto_Mono,
  Space_Grotesk,
  Syne,
} from "next/font/google";

// Interface fonts, preloaded.
const inter = Inter({ subsets: ["latin"], variable: "--font-bp-body" });
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-bp-display" });

// Caption-only fonts, fetched on demand.
// next/font needs literal options here, so each call spells them out.
const montserrat = Montserrat({ subsets: ["latin"], preload: false, display: "block", style: ["normal", "italic"], variable: "--bp-font-montserrat" });
const poppins = Poppins({ subsets: ["latin"], preload: false, display: "block", weight: ["400", "600", "800"], style: ["normal", "italic"], variable: "--bp-font-poppins" });
const syne = Syne({ subsets: ["latin"], preload: false, display: "block", variable: "--bp-font-syne" });
const oswald = Oswald({ subsets: ["latin"], preload: false, display: "block", variable: "--bp-font-oswald" });
const bebas = Bebas_Neue({ subsets: ["latin"], preload: false, display: "block", weight: "400", variable: "--bp-font-bebas" });
const anton = Anton({ subsets: ["latin"], preload: false, display: "block", weight: "400", variable: "--bp-font-anton" });
const archivoBlack = Archivo_Black({ subsets: ["latin"], preload: false, display: "block", weight: "400", variable: "--bp-font-archivo-black" });
const righteous = Righteous({ subsets: ["latin"], preload: false, display: "block", weight: "400", variable: "--bp-font-righteous" });
const bangers = Bangers({ subsets: ["latin"], preload: false, display: "block", weight: "400", variable: "--bp-font-bangers" });
const playfair = Playfair_Display({ subsets: ["latin"], preload: false, display: "block", style: ["normal", "italic"], variable: "--bp-font-playfair" });
const dmSerif = DM_Serif_Display({ subsets: ["latin"], preload: false, display: "block", weight: "400", style: ["normal", "italic"], variable: "--bp-font-dm-serif" });
const caveat = Caveat({ subsets: ["latin"], preload: false, display: "block", variable: "--bp-font-caveat" });
const pacifico = Pacifico({ subsets: ["latin"], preload: false, display: "block", weight: "400", variable: "--bp-font-pacifico" });
const marker = Permanent_Marker({ subsets: ["latin"], preload: false, display: "block", weight: "400", variable: "--bp-font-marker" });
const robotoMono = Roboto_Mono({ subsets: ["latin"], preload: false, display: "block", style: ["normal", "italic"], variable: "--bp-font-roboto-mono" });

/** Class names that declare every font's CSS variable. */
export const fontVariables = [
  inter,
  grotesk,
  montserrat,
  poppins,
  syne,
  oswald,
  bebas,
  anton,
  archivoBlack,
  righteous,
  bangers,
  playfair,
  dmSerif,
  caveat,
  pacifico,
  marker,
  robotoMono,
]
  .map((f) => f.variable)
  .join(" ");
