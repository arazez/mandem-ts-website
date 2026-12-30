// Easter egg: hide and seek with John Lemon, the mascot. Click him on the home
// page and he runs off to hide on another page, leaving a sign with a clue.
// Each time he's caught he runs to the next page; after five he goes home and
// wears gold sunglasses in this browser for good. He gives up hiding after an
// hour. Kept in this browser only. Started by layout.js on every page.
import { el } from "./ui.js";

const HUNT_KEY = "john-hunt"; // { route: [five page ids], caught: 0 to 5, at: last move }
const GOLD_KEY = "john-gold";
const CATCHES = 5;
const GIVES_UP_AFTER = 60 * 60 * 1000;
const STAY_READABLE = 9000;

// `over`: he peeks over the top of the first match. `nav`: he hangs from the
// navbar. Not Supporters: nothing should distract from donating.
const SPOTS = {
  commands: { over: "#site-footer", clue: "Getting to the bottom of these commands." },
  perks: { over: "#earnCard", clue: "Off to see how you earn perks." },
  live: { over: "#chessList", clue: "Off to watch some chess." },
  leaderboards: { nav: true, clue: "Going to hang out with the top players." },
  rules: { over: "main .card", clue: "Off to read the rules. For once." },
  faq: { over: "details.faq:last-of-type", clue: "I've got questions. This is my last one." }
};

const CAUGHT_LINES = [
  "Lucky guess.",
  "Are you following me?",
  "How are you this good?",
  "Right, no more going easy on you.",
  "Fine, you win. I'm going home."
];
const RETIRED_LINES = ["I'm done running.", "Nice shades, eh?", "Go and chase a lime."];

const page = document.body.dataset.page;
const still = window.matchMedia("(prefers-reduced-motion: reduce)");

// --- What this browser remembers -----------------------------------------------
function read(key) {
  try { return localStorage.getItem(key); } catch (err) { return null; }
}

function isGold() {
  return read(GOLD_KEY) === "1";
}

function currentHunt() {
  try {
    const hunt = JSON.parse(read(HUNT_KEY));
    const good = hunt && Array.isArray(hunt.route) && hunt.route.length === CATCHES &&
      hunt.route.every((id) => Object.hasOwn(SPOTS, id)) &&
      Number.isInteger(hunt.caught) && hunt.caught >= 0 && hunt.caught <= CATCHES;
    return good && Date.now() - hunt.at < GIVES_UP_AFTER ? hunt : null;
  } catch (err) {
    return null;
  }
}

function save(hunt) {
  localStorage.setItem(HUNT_KEY, JSON.stringify({ ...hunt, at: Date.now() }));
}

function newRoute() {
  const pages = Object.keys(SPOTS);
  for (let i = pages.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pages[i], pages[j]] = [pages[j], pages[i]];
  }
  return pages.slice(0, CATCHES);
}

// --- Drawing him ---------------------------------------------------------------
// lemon.svg#run has legs, lemon.svg#gold has the gold sunglasses.
function picture(look = "") {
  const img = el("img");
  img.src = "/assets/lemon.svg" + (look && "#" + look);
  img.alt = "";
  img.draggable = false;
  return img;
}

// Runs from where `from` is, right across the page and off the far side.
function runOff(from) {
  if (still.matches) return;
  const box = from.getBoundingClientRect();
  const size = Math.max(box.width, 88);
  const x = box.left + (box.width - size) / 2;
  const y = Math.max(0, Math.min(window.innerHeight - size, box.bottom - size));
  const right = x + size / 2 < window.innerWidth / 2;
  const goal = right ? window.innerWidth + 20 : -size - 20;
  const runner = el("div", "john-runner" + (right ? "" : " leftward"), picture("run"));
  runner.style.width = size + "px";
  const track = el("div", "john-track", runner);
  track.setAttribute("aria-hidden", "true");
  document.body.append(track);
  const pause = 450;
  const dash = Math.abs(goal - x) / 0.75; // pixels per millisecond
  const total = pause + dash;
  runner.animate([
    { transform: `translate(${x}px, ${y}px)`, easing: "ease-out" },
    { transform: `translate(${x}px, ${y - size * 0.35}px)`, offset: (pause * 0.45) / total, easing: "ease-in" },
    { transform: `translate(${x}px, ${y}px)`, offset: pause / total, easing: "ease-in" },
    { transform: `translate(${goal}px, ${y}px)` }
  ], { duration: total, fill: "forwards" }).finished.finally(() => track.remove());
}

// --- Hiding on a page -------------------------------------------------------------
function hide(spot) {
  const john = el("button", "john-peek" + (spot.nav ? " hanging" : ""), picture());
  john.type = "button";
  john.setAttribute("aria-label", "Catch John Lemon");
  const place = el("div", "john-hides", john);
  if (spot.nav) {
    document.getElementById("site-nav").append(place);
  } else {
    const cover = document.querySelector(spot.over);
    if (!cover) return;
    cover.before(place);
  }
  john.addEventListener("click", () => {
    const hunt = currentHunt();
    // Already caught in another tab, or he gave up.
    if (!hunt || hunt.route[hunt.caught] !== page) { place.remove(); return; }
    hunt.caught += 1;
    save(hunt);
    const won = hunt.caught === CATCHES;
    if (won) {
      localStorage.setItem(GOLD_KEY, "1");
      goldLogo();
    }
    runOff(john);
    place.remove();
    announce(hunt, won);
  });
}

function announce(hunt, won) {
  document.querySelector(".john-toast")?.remove();
  const toast = el("div", "john-toast");
  toast.setAttribute("role", "status");
  toast.addEventListener("click", () => toast.remove());
  document.body.append(toast);
  // Filled in after it's on the page, so screen readers read it out.
  requestAnimationFrame(() => toast.append(
    el("strong", null, `Caught ${hunt.caught} of ${CATCHES}`),
    el("span", null, CAUGHT_LINES[hunt.caught - 1] + (won ? "" : " " + SPOTS[hunt.route[hunt.caught]].clue))));
  setTimeout(() => toast.remove(), STAY_READABLE);
}

function goldLogo() {
  const logo = document.querySelector(".nav-brand img");
  if (logo) logo.src = "/assets/lemon.svg#gold";
}

// --- The home page ----------------------------------------------------------------
function home() {
  const old = document.querySelector(".hero-lemon");
  if (!old) return;
  const hunt = currentHunt();
  if (hunt && hunt.caught < CATCHES) {
    old.replaceWith(sign(hunt));
    return;
  }

  const john = el("button", "john-home", picture(isGold() ? "gold" : ""));
  john.type = "button";
  john.setAttribute("aria-label", "John Lemon");
  const says = el("span", "john-says");
  says.setAttribute("role", "status");
  const spot = el("div", "hero-lemon", john, says);
  old.replaceWith(spot);

  let quiet;
  const say = (line) => {
    says.textContent = line;
    spot.classList.add("talking");
    clearTimeout(quiet);
    quiet = setTimeout(() => spot.classList.remove("talking"), 4000);
  };

  if (hunt) { // caught five times: this is him getting home
    localStorage.removeItem(HUNT_KEY);
    requestAnimationFrame(() => say("Worth it for the gold shades."));
  }

  let line = 0;
  john.addEventListener("click", () => {
    if (isGold()) {
      say(RETIRED_LINES[line++ % RETIRED_LINES.length]);
      return;
    }
    const fresh = { route: newRoute(), caught: 0 };
    try { save(fresh); } catch (err) { return; } // nothing can be remembered, so no game
    runOff(john);
    spot.replaceWith(sign(fresh));
  });
}

function sign(hunt) {
  const note = el("div", "john-sign", el("strong", null, "BRB"), el("span", null, SPOTS[hunt.route[hunt.caught]].clue));
  note.setAttribute("role", "status");
  return el("div", "hero-lemon away", picture(), note);
}

// --- Start, and again when the page comes back or another tab moves him ---------------
function setUp() {
  document.querySelector(".john-hides")?.remove();
  if (isGold()) goldLogo();
  if (page === "home") {
    home();
    return;
  }
  const hunt = currentHunt();
  if (hunt && hunt.route[hunt.caught] === page) hide(SPOTS[page]);
}

export function startHideAndSeek() {
  if (page !== "home" && !Object.hasOwn(SPOTS, page)) {
    if (isGold()) goldLogo();
    return;
  }
  setUp();
  window.addEventListener("pageshow", (e) => { if (e.persisted) setUp(); }); // the Back button
  window.addEventListener("storage", (e) => { if (e.key === HUNT_KEY) setUp(); });
}
