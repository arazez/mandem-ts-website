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

const saved = (key) => {
  try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; /* storage blocked */ }
};
const save = (key, value) => {
  try { localStorage.setItem(key, String(value)); } catch { /* not remembered, that's fine */ }
};

function slider(name, min, value, onInput) {
  const input = el("input");
  input.type = "range";
  input.min = String(min);
  input.max = "100";
  input.value = String(value);
  input.addEventListener("input", () => onInput(Number(input.value)));
  return { input, label: el("label", "watch-slider", el("span", null, name), input) };
}

// Volume and mute go to the frame, which plays the sound. The volume and the
// size are remembered in this browser; mute isn't, so nobody wonders later.
function soundControls() {
  let muted = false;
  const mute = el("button", "btn btn-outline", "Mute");
  mute.type = "button";
  const volume = slider("Volume", 1, saved("screenVolume") || 100, (value) => {
    save("screenVolume", value);
    muted = false;
    apply();
  });
  function apply() {
    mute.textContent = muted ? "Unmute" : "Mute";
    if (vdo) vdo.send({ volume: Number(volume.input.value) / 100, mute: muted });
  }
  mute.addEventListener("click", () => {
    muted = !muted;
    apply();
  });
  return { mute, volume: volume.label, apply };
}

function watch() {
  const waiting = el("p", "pic-message", "Connecting…");
  waiting.setAttribute("role", "status");
  const wide = el("button", "btn btn-outline", "Full screen");
  wide.type = "button";
  const sound = soundControls();
  vdo = watchFrame(share.stream, share.nickname, (action, value) => {
    if (/track-added$/.test(action)) sound.apply();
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
  const player = el("div", "watch-player", el("div", "vdo-holder", frame));
  const resize = (percent) => {
    player.style.setProperty("--size", String(percent / 100));
    player.classList.add("sized");
  };
  const size = slider("Size", 30, saved("screenSize") || 100, (value) => {
    save("screenSize", value);
    resize(value);
  });
  size.label.classList.add("watch-size");
  fill(root, el("div", "screen-bar", waiting, el("div", "watch-controls", sound.mute, sound.volume, size.label, wide)), player);
  if (saved("screenSize")) resize(saved("screenSize"));
  else size.input.value = String(Math.round((player.offsetWidth / document.documentElement.clientWidth) * 100));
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
