// maps.ts — CMP-64: Google Maps embed recognition. A pasted maps URL becomes
// the keyless embed iframe source (q -> the map's own search/pin); share and
// place URLs iframe themselves (the map UI is the embed). Everything else
// returns null and keeps the embed block's link card.

/** Maps URL -> keyless embed iframe src, or null when the URL is not a map. */
export function mapsEmbedSrc(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  const isMaps =
    host === "maps.google.com" ||
    host === "maps.app.goo.gl" ||
    (host.endsWith("google.com") && u.pathname.startsWith("/maps")) ||
    (host === "goo.gl" && u.pathname.startsWith("/maps/"));
  if (!isMaps) return null;
  const q = u.searchParams.get("q") ?? u.searchParams.get("query");
  if (q) return `https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=15&output=embed`;
  return url; // share/place URLs: the map UI itself is the embed
}