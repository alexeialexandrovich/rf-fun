// Event themes for the photo booth. The layout is the VIS 2026 conference
// booth's (photobooth.py + branding.py), and a theme only swaps the words and
// colours, so the booth can be reused at the next event without code changes:
// add an entry here and open photo-booth/?event=<id>.
//
// Fields
//   header       title in the live screen's top bar
//   poweredBy    small line after the title
//   boothLabel   black tab over the photo frame on the strip and the cards
//   letters      giant accent letters bleeding off the strip's right edge
//   place        top-right of the strip ("" hides it)
//   site         bottom-left of the strip
//   title        the big stacked title under the photos (one line per entry)
//   byRoboflow   adds "by roboflow" under the title
//   mark         "vis" draws the VIS circle mark; null leaves it out
//   accent       colour of the giant letters
//   filePrefix   start of the downloaded file names
//   locked       true asks for the booth password first, and lets guests email
//                their photos (mail.js)
//
// layout: "cobrand" swaps the VIS badge look for a "roboflow x partner" strip with
// a colour footer. It uses header, poweredBy, boothLabel, place, site and filePrefix
// from above, plus:
//   partner      name set beside the roboflow logo ("" = roboflow alone)
//   headline     big footer text (default: the partner)
//   dates        line(s) under it; "|" separates them
//   motif        footer artwork: "sydney" or null
//   color        main colour (accent is the lighter one)

export const THEMES = {
  "vis-2026": {
    name: "Visual Intelligence Summit 2026",
    header: "SITE SAFETY PHOTOBOOTH",
    poweredBy: "powered by Roboflow",
    boothLabel: "VIS PHOTO BOOTH",
    letters: "VIS",
    place: "SAN FRANCISCO",
    site: "SUMMIT.ROBOFLOW.COM",
    title: ["Visual", "Intelligence", "Summit"],
    byRoboflow: true,
    mark: "vis",
    accent: "rgb(208, 200, 244)",
    filePrefix: "VIS-2026",
  },
  "neurips-2026": {
    locked: true,
    layout: "cobrand",
    name: "Roboflow x NeurIPS 2026",
    header: "ROBOFLOW x NEURIPS PHOTO BOOTH",
    poweredBy: "powered by Roboflow",
    boothLabel: "PHOTO BOOTH",
    partner: "NeurIPS",
    place: "SYDNEY",
    dates: "Sydney, Australia  |  6\u201312 December 2026",
    site: "ROBOFLOW.COM",
    motif: "sydney",
    color: "rgb(103, 6, 206)",
    accent: "rgb(208, 200, 244)",
    filePrefix: "Roboflow-NeurIPS-2026",
  },
  // The default on fun.roboflow.com: the same layout without event branding.
  "roboflow": {
    name: "Roboflow Fun",
    header: "SITE SAFETY PHOTOBOOTH",
    poweredBy: "powered by Roboflow",
    boothLabel: "ROBOFLOW PHOTO BOOTH",
    letters: "FUN",
    place: "",
    site: "FUN.ROBOFLOW.COM",
    title: ["Safety", "Photo", "Booth"],
    byRoboflow: true,
    mark: null,
    accent: "rgb(208, 200, 244)",
    filePrefix: "Roboflow-Photo-Booth",
  },
};

export const DEFAULT_THEME = "roboflow";

/** The theme named by ?event=, else the default. */
export function themeFromUrl(search = location.search) {
  const id = new URLSearchParams(search).get("event");
  return THEMES[id] ? { id, ...THEMES[id] } : { id: DEFAULT_THEME, ...THEMES[DEFAULT_THEME] };
}
