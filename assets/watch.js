// Watching someone's shared screen (!screenshare): mandem.arazez.com/watch#<id>.
// The bot says whose it is and which stream; VDO.Ninja's frame shows it
// (vdo.js). The name is inserted as text, never HTML.
// Watching starts on a click, because browsers allow sound only after one.
// Local testing: ?api=http://localhost:39365/gunsmoke-bot/screen (see pic.js).
import { el, fill, icon, notice, queryParam } from "./ui.js";
import { formatUkMoment } from "./time.js";
import { watchFrame } from "./vdo.js";

const API = (queryParam("api") || "https://breakfastchief.baron.usbx.me/gunsmoke-bot/screen") + "/api/watch";
const CHECK_MS = 15000;
const SLOW_MS = 20000;
const IDLE_MS = 3000;
const PICTURE_MS = 3000;
const root = document.getElementById("watch");
const title = document.getElementById("watchTitle");
const lead = document.getElementById("watchLead");

let share = null;  // what the bot says about it
let vdo = null;
let timer = null;
let slow = null;
let arriving = null; // set once the new video has arrived but may not show yet
const waiting = el("p", "pic-message");
waiting.setAttribute("role", "status");
// Covers the frame while it connects: a change of quality hangs up first, and
// VDO.Ninja then shows a waving hand and a Refresh button.
const buffering = el("div", "watch-buffering", el("span", "watch-spinner"));
buffering.setAttribute("aria-hidden", "true"); // "waiting" says it in words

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
  clearTimeout(arriving);
  if (vdo) vdo.close();
  vdo = null;
}

function over() {
  const name = share && share.nickname;
  close();
  share = null;
  title.textContent = "Watch a screen";
  lead.textContent = "Shared from TeamSpeak.";
  fill(root, notice(name ? name + " has stopped sharing" : "This share is over", "If it starts again, there'll be a new link."));
}

async function check() {
  try {
    const now = await ask();
    if (!share) return;
    if (!now) return over();
    if (vdo && now.quality !== share.quality) {
      share = now;
      connecting("The picture quality is changing…");
      vdo.setQuality(share.quality);
    }
  } catch { /* the bot is away for a moment: the picture doesn't need it */ }
}

const saved = (key) => {
  try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; /* storage blocked */ }
};
const save = (key, value) => {
  try { localStorage.setItem(key, String(value)); } catch { /* not remembered, that's fine */ }
};

// Volume and mute go to the frame, which plays the sound. The volume and the
// size are remembered in this browser; mute isn't, so nobody wonders later.
function soundControls() {
  let muted = false;
  const mute = el("button", "btn", "Mute");
  mute.type = "button";
  const volume = el("input");
  volume.type = "range";
  volume.min = "1";
  volume.max = "100";
  volume.value = String(saved("screenVolume") || 100);
  volume.addEventListener("input", () => {
    save("screenVolume", volume.value);
    muted = false;
    apply();
  });
  function apply() {
    mute.textContent = muted ? "Unmute" : "Mute";
    if (vdo) vdo.send({ volume: Number(volume.value) / 100, mute: muted });
  }
  mute.addEventListener("click", () => {
    muted = !muted;
    apply();
  });
  return { mute, volume: el("label", "watch-slider", el("span", null, "Volume"), volume), apply };
}

// Drag any corner to make the player bigger or smaller; double-click one for
// the usual size. It's centred, so the width grows by twice what a corner
// moves. The size is kept as a share of the browser window's width.
function resizable(player, frame) {
  const room = () => window.innerWidth - 40; // 100vw - 2.5rem, as in site.css
  const size = (width) => {
    const percent = Math.min(100, Math.max((320 / room()) * 100, (width / room()) * 100));
    player.style.setProperty("--size", String(percent / 100));
    player.classList.add("sized");
    save("screenSize", percent.toFixed(1));
  };
  ["top left", "top right", "bottom left", "bottom right"].forEach((corner) => {
    const grip = el("div", "watch-grip " + corner);
    grip.title = "Drag to resize, double-click for the usual size";
    const right = corner.endsWith("right") ? 1 : -1;
    const down = corner.startsWith("bottom") ? 1 : -1;
    let from = null;
    grip.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      from = { x: e.clientX, y: e.clientY, width: player.offsetWidth };
      frame.style.pointerEvents = "none"; // or the frame takes the mouse
    });
    grip.addEventListener("pointermove", (e) => {
      if (!from) return;
      const across = (e.clientX - from.x) * right * 2;
      const along = (e.clientY - from.y) * down * (16 / 9);
      size(from.width + (Math.abs(across) > Math.abs(along) ? across : along));
    });
    const done = () => {
      from = null;
      frame.style.pointerEvents = "";
    };
    grip.addEventListener("pointerup", done);
    grip.addEventListener("pointercancel", done);
    grip.addEventListener("dblclick", () => {
      player.classList.remove("sized");
      save("screenSize", 0);
    });
    player.append(grip);
  });
  if (saved("screenSize")) size((saved("screenSize") / 100) * room());
}

// The box around the frame goes full screen, not the frame itself, so there can
// be a button on top of the picture to leave. It hides, with the mouse pointer,
// until the mouse moves or the screen is tapped. In full screen the frame
// doesn't take the mouse (site.css), or the page wouldn't know it moved.
function fullScreen(holder) {
  const enter = el("button", "btn", "Full screen");
  enter.type = "button";
  enter.addEventListener("click", () => holder.requestFullscreen().catch(() => {}));
  const exit = el("button", "btn watch-exit", icon("x"), "Exit full screen");
  exit.type = "button";
  exit.addEventListener("click", () => document.exitFullscreen().catch(() => {}));
  holder.append(exit);
  let idle = null;
  const wake = () => {
    holder.classList.remove("idle");
    clearTimeout(idle);
    idle = setTimeout(() => holder.classList.add("idle"), IDLE_MS);
  };
  ["fullscreenchange", "pointermove", "pointerdown"].forEach((event) => holder.addEventListener(event, wake));
  return enter;
}

function connecting(text) {
  waiting.textContent = text;
  buffering.hidden = false;
  clearTimeout(arriving);
  arriving = null;
  clearTimeout(slow);
  slow = setTimeout(() => {
    waiting.textContent = "Still connecting. If nothing shows, refresh the page; it may also be full (10 people at most).";
  }, SLOW_MS);
}

function showPicture() {
  clearTimeout(arriving);
  arriving = null;
  buffering.hidden = true;
}

function watch() {
  const sound = soundControls();
  vdo = watchFrame(share.stream, share.nickname, share.quality, (action, value) => {
    if (/track-added$/.test(action)) sound.apply();
    if (action === "new-video-track-added") {
      clearTimeout(slow);
      waiting.textContent = "";
      // Its shape is known as the first picture shows. In case that's never said, don't hide it for long.
      clearTimeout(arriving);
      arriving = setTimeout(showPicture, PICTURE_MS);
    } else if (action === "aspect-ratio") {
      if (arriving) showPicture(); // not one from the connection being closed
    } else if ((action === "remote-screenshare-state" || action === "view-connection") && value === false) check();
  });
  const { frame } = vdo;
  connecting("Connecting…");
  timer = setInterval(check, CHECK_MS);
  const holder = el("div", "vdo-holder", frame, buffering); // before the exit button, which stays on top
  const player = el("div", "watch-player", holder);
  fill(root, el("div", "screen-bar", waiting, el("div", "watch-controls", sound.mute, sound.volume, fullScreen(holder))), player);
  resizable(player, frame);
}

async function load() {
  close();
  try {
    share = await ask();
    if (!share) return over();
    title.textContent = share.nickname + "'s screen";
    lead.textContent = "Shared since " + formatUkMoment(new Date(share.since)) + ". Nobody here can see your IP address.";
    const start = el("button", "btn btn-main", "Watch");
    start.type = "button";
    start.addEventListener("click", watch);
    fill(root, el("div", "card watch-start", start));
  } catch {
    fill(root, notice("Can't reach the bot right now", "Refresh the page in a minute."));
  }
}
window.addEventListener("hashchange", load);
load();
