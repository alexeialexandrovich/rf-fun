// The hub: renders experiences.json as cards grouped by use case (Games,
// Experiences, Demos), with a filter chip per category, and starts the
// keypoint hero. Adding an experience is one entry in experiences.json; see
// README.md for the fields.

const catalogEl = document.querySelector("[data-catalog]");
const filtersEl = document.querySelector("[data-filters]");
const statusEl = document.querySelector("[data-status]");

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null) n.append(kid);
  return n;
};

export const matchesFilter = (exp, filter) => filter === "all" || exp.category === filter;

function media(exp) {
  const box = el("div", { class: "card-media" });
  const flags = el("div", { class: "card-flags" });
  if (exp.badge) flags.append(el("span", { class: "flag hot", text: exp.badge }));
  if (exp.external) flags.append(el("span", { class: "flag", text: "External site ↗" }));
  else if (exp.needs?.includes("webcam")) flags.append(el("span", { class: "flag", text: "Webcam" }));
  box.append(flags);

  const art = exp.art || {};
  if (art.poster) {
    box.append(el("img", { src: art.poster, alt: "", loading: "lazy", decoding: "async" }));
    if (art.video && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Preview clip plays on hover only, loaded lazily on first hover.
      const v = el("video", { muted: true, loop: true, playsinline: true, preload: "none", "aria-hidden": "true" });
      v.muted = true;
      const card = () => box.closest(".card");
      queueMicrotask(() => {
        const c = card();
        if (!c) return;
        c.addEventListener("mouseenter", () => {
          if (!v.src) { v.src = art.video; v.addEventListener("canplay", () => v.classList.add("ready"), { once: true }); }
          v.play().catch(() => {});
        });
        c.addEventListener("mouseleave", () => v.pause());
      });
      box.append(v);
    }
  } else {
    box.append(
      el("div", { class: "art", "data-tone": art.tone || "brand", "aria-hidden": "true" },
        el("div", { class: "art-box" },
          el("span", { class: "art-label" }, art.label || exp.id, el("b", { text: art.score || "0.95" })),
          el("span", { class: "art-emoji", text: art.emoji || "✨" }),
        ),
      ),
    );
  }
  return box;
}

function card(exp) {
  const link = el("a", { href: exp.href, text: exp.title });
  if (exp.external) { link.target = "_blank"; link.rel = "noopener"; }
  const needs = exp.needs?.length ? `Needs ${exp.needs.join(", ")}` : "No camera needed";
  return el("li", { class: "card", "data-id": exp.id },
    media(exp),
    el("div", { class: "card-body" },
      el("p", { class: "card-by", text: exp.external ? `By ${exp.by} · ${new URL(exp.href).hostname}` : `By ${exp.by}` }),
      el("h4", {}, link),
      el("p", { class: "card-sum", text: exp.summary }),
      el("ul", { class: "tags", "aria-label": "Tags" }, (exp.tags || []).map((t) => el("li", { class: "tag", text: t }))),
      el("div", { class: "card-foot" },
        el("span", { text: `${exp.model} · ${needs}` }),
        el("span", { class: "card-go", "aria-hidden": "true", text: exp.external ? "Visit ↗" : "Play →" }),
      ),
    ),
  );
}

function render(catalog, filter) {
  catalogEl.replaceChildren();
  let shown = 0;
  for (const section of catalog.categories) {
    const list = catalog.experiences.filter((e) => e.category === section.id && matchesFilter(e, filter));
    if (!list.length) continue;
    shown += list.length;
    catalogEl.append(
      el("section", { class: "group", "aria-labelledby": `g-${section.id}` },
        el("div", { class: "group-head" },
          el("h3", { id: `g-${section.id}`, text: section.title }),
          el("p", { text: section.blurb }),
        ),
        el("ul", { class: "grid" }, list.map(card)),
      ),
    );
  }
  if (!shown) catalogEl.append(el("p", { class: "empty", text: "Nothing here yet." }));
  statusEl.textContent = `${shown} experience${shown === 1 ? "" : "s"} shown`;
}

function filters(catalog) {
  return [{ id: "all", title: "All" }, ...catalog.categories];
}

function renderFilters(catalog, active, onPick) {
  filtersEl.replaceChildren(
    ...filters(catalog).map((f) => {
      const n = catalog.experiences.filter((e) => matchesFilter(e, f.id)).length;
      const b = el("button", { class: "chip", type: "button", "aria-pressed": String(f.id === active) },
        f.title, el("span", { class: "n", text: n }));
      b.addEventListener("click", () => onPick(f.id));
      return b;
    }),
  );
}

function fromHash(catalog) {
  const m = location.hash.match(/filter=([\w-]+)/);
  return m && filters(catalog).some((f) => f.id === m[1]) ? m[1] : "all";
}

async function main() {
  let catalog;
  try {
    const res = await fetch("experiences.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(res.status);
    catalog = await res.json();
  } catch (err) {
    catalogEl.append(el("p", { class: "catalog-error", text: "Could not load the experiences list. Reload to try again." }));
    console.error(err);
    return;
  }
  for (const dd of document.querySelectorAll("[data-stat]")) {
    dd.textContent = catalog.experiences.filter((e) => e.category === dd.dataset.stat).length;
  }
  const pick = (f) => {
    renderFilters(catalog, f, (next) => {
      history.replaceState(null, "", next === "all" ? "#experiences" : `#filter=${next}`);
      pick(next);
    });
    render(catalog, f);
  };
  pick(fromHash(catalog));
}

// --------------------------------------------------------------- hero

// The dancer is the Games landing's own module, served from /play/. Its
// no-WebGL fallback uses page-relative media/ paths, so the hub supplies its
// own fallback with play/media/ instead.
function heroVideo(hero) {
  hero.classList.add("hero-static");
  const slot = hero.querySelector("[data-hero-video]");
  if (!slot || slot.childElementCount) return;
  const v = el("video", { muted: true, loop: true, playsinline: true, preload: "metadata", poster: "play/media/hero.jpg", "aria-hidden": "true" });
  v.muted = true;
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) v.autoplay = true;
  v.append(el("source", { src: "play/media/hero.webm", type: "video/webm" }), el("source", { src: "play/media/hero.mp4", type: "video/mp4" }));
  v.lastElementChild.addEventListener("error", () => v.remove());
  slot.append(v);
}

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function startHero() {
  const hero = document.getElementById("hero");
  const canvas = document.getElementById("hero-canvas");
  if (!hero || !canvas) return;
  if (!hasWebGL()) return heroVideo(hero);
  import("./play/landing/hero.js")
    .then((m) => m.startHero(canvas, {
      reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
      assetBase: "play/assets/dance/",
    }))
    .catch((err) => {
      console.warn("hero:", err);
      heroVideo(hero);
    });
}

startHero(); // never waits for, or blocks, the catalog
main();
