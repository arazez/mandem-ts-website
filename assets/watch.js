// Watching someone's shared screen (!screenshare): mandem.arazez.com/watch#<id>.
// The bot says whose it is and which stream; VDO.Ninja's frame shows it
// (vdo.js). The name is inserted as text, never HTML.
// Watching starts on a click, because browsers allow sound only after one.
// Local testing: ?api=http://localhost:39365/uno/screen (see pic.js).
import { el, fill, notice, queryParam } from "./ui.js";
import { formatUkMoment } from "./time.js";
import { watchFrame } from "./vdo.js";

const API = (queryParam("api") || "https://breakfastchief.baron.usbx.me/uno/screen") + "/api/watch";
const CHECK_MS = 15000;
const SLOW_MS = 20000;
const root = document.getElementById("watch");
const title = document.getElementById("watchTitle");
const lead = document.getElementById("watchLead");

let share = null;  // what the bot says about it
let vdo = null;
let timer = null;
let slow = null;

async function ask() {
  const id = window.location.hash.slice(1);
  if (!/^[A-Za-z0-9_-]{24}$/.test(id)) return null;
  const res = await fetch(API, { cache: "no-store", headers: { Authorization: "Bearer " + id } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("The bot answered " + res.status);
  return res.json();
}

function close() {
  clearInterval(timer);
  clearTimeout(slow);
  if (vdo) vdo.close();
  vdo = null;
}

function over() {
  const name = share && share.nickname;
  close();
  share = null;
  title.textContent = "Watch a screen";
  lead.textContent = "Shared from TeamSpeak.";
  fill(root, notice(name ? name + " has stopped sharing" : "This share is over", "If it starts again, a new link is posted in the channel."));
}

async function check() {
  try {
    if (!(await ask()) && share) over();
  } catch { /* the bot is away for a moment: the picture doesn't need it */ }
}

function watch() {
  const waiting = el("p", "pic-message", "Connecting…");
  waiting.setAttribute("role", "status");
  const wide = el("button", "btn btn-outline", "Full screen");
  wide.type = "button";
  vdo = watchFrame(share.stream, share.nickname, (action, value) => {
    if (action === "new-video-track-added") {
      clearTimeout(slow);
      waiting.textContent = "";
    } else if ((action === "remote-screenshare-state" || action === "view-connection") && value === false) check();
  });
  const { frame } = vdo;
  wide.addEventListener("click", () => frame.requestFullscreen().catch(() => {}));
  slow = setTimeout(() => {
    waiting.textContent = "Still connecting. If nothing shows, refresh the page; it may also be full (10 people at most).";
  }, SLOW_MS);
  timer = setInterval(check, CHECK_MS);
  fill(root, el("div", "screen-bar", waiting, wide), el("div", "vdo-holder", frame));
}

async function load() {
  close();
  try {
    share = await ask();
    if (!share) return over();
    title.textContent = share.nickname + "'s screen";
    lead.textContent = "Shared since " + formatUkMoment(new Date(share.since)) + ". Nobody here can see your IP address.";
    const start = el("button", "btn uno-again-btn", "▶ Watch");
    start.type = "button";
    start.addEventListener("click", watch);
    fill(root, el("div", "card pic-zone", start));
  } catch {
    fill(root, notice("Can't reach the bot right now", "Refresh the page in a minute."));
  }
}
window.addEventListener("hashchange", load);
load();
