// style-assets.ts — the vendored idea theme graphics, indexed for the Style
// tab and the style library. Every path is a real asset harvested from
// the theme CDN (the URLs embedded in my app idea's DocumentTemplates), served from
// apps/leon-web/public/theme so the UI stays offline-deterministic.

export const BACKDROPS = [
  "childhood-backdrop.jpeg",
  "collage-backdrop.jpg",
  "floradora-backdrop.jpeg",
  "handmade-backdrop.jpeg",
  "infinity-void-backdrop.jpeg",
  "outlines-backdrop.jpeg",
  "paper-backdrop.jpg",
  "paris-2024-backdrop.jpg",
  "partners-in-crime-backdrop.jpeg",
  "road-trip-backdrop.jpeg",
  "stillness-backdrop.jpeg",
  "winter-light-backdrop.jpeg",
].map((f) => "/theme/backdrop/" + f);

export const WASHIS = [
  "washi-childhood.jpg",
  "washi-folk-art-blue.jpg",
  "washi-handmade.jpeg",
  "washi-kids-room.jpg",
  "washi-puffs-and-cream.jpg",
  "washi-spooky.png",
].map((f) => "/theme/washi/" + f);

export const COVERS = [
  "blurry-bloom-cover.jpeg",
  "gjjb-cover.png",
  "morning-cover.jpeg",
  "partners-in-crime-cover.jpg",
  "winter-light-cover.jpeg",
].map((f) => "/theme/cover/" + f);

/** Card-document colours/previews (the theme/cards asset family). */
export const CARD_ASSETS = [
  "collage-card-1.jpeg",
  "collage-card-2.jpeg",
  "collage-card-3.jpeg",
  "collage-card-4.jpeg",
  "collage-card-5.jpeg",
  "collage-card-6.jpeg",
].map((f) => "/theme/cards/" + f);

/** Curated style library — my app idea's "All Styles" cards, rebuilt from the
 *  vendored graphics. "Tailored Style" is the user's own combination. */
export interface StyleCard {
  name: string;
  backdrop: string;
  fontFamily: string;
  cover?: string;
  card?: string;
}

export const STYLES: StyleCard[] = [
  { name: "Winter Light", backdrop: "/theme/backdrop/winter-light-backdrop.jpeg", fontFamily: "system", cover: "/theme/cover/winter-light-cover.jpeg", card: "/theme/cards/collage-card-1.jpeg" },
  { name: "Collage", backdrop: "/theme/backdrop/collage-backdrop.jpg", fontFamily: "system-rounded", card: "/theme/cards/collage-card-2.jpeg" },
  { name: "Stillness", backdrop: "/theme/backdrop/stillness-backdrop.jpeg", fontFamily: "system-serif", card: "/theme/cards/collage-card-3.jpeg" },
  { name: "Infinity Void", backdrop: "/theme/backdrop/infinity-void-backdrop.jpeg", fontFamily: "system-mono", card: "/theme/cards/collage-card-4.jpeg" },
  { name: "Road Trip", backdrop: "/theme/backdrop/road-trip-backdrop.jpeg", fontFamily: "system", card: "/theme/cards/collage-card-5.jpeg" },
  { name: "Paper", backdrop: "/theme/backdrop/paper-backdrop.jpg", fontFamily: "system-serif", card: "/theme/cards/collage-card-6.jpeg" },
];

/** Light/dark colour pairs offered by the COLOR rows. */
export const DOC_COLORS = [
  "#FFFFFF #222222",
  "#CBF1E8 #00503C",
  "#FDEBD2 #7A4A12",
  "#E5E4DC #1C1C1C",
  "#DCE7F5 #16324F",
  "#F6D7E3 #5C1F38",
];
export const TEXT_COLORS = [
  "#2A2A2A #E8E8E8",
  "#1E4C41 #DBE8D5",
  "#4F3A78 #E4DCF5",
  "#7A2E12 #F5E1D6",
];