// Sharing page for screens (!screenshare). The bot sends each person a private
// link, mandem.arazez.com/screen#<token>; the token never reaches GitHub.
// VDO.Ninja's frame does the sharing (vdo.js). This page tells the bot when it
// really starts, so a link to watch goes in the channel, and when it stops.
// Every share is a new stream: the bot hands out the next one each time.
// Local testing: ?api=http://localhost:39365/gunsmoke-bot/screen (see pic.js).
import { el, fill, icon, notice, queryParam } from "./ui.js";
import { shareFrame } from "./vdo.js";

const API = (queryParam("api") || "https://breakfastchief.baron.usbx.me/gunsmoke-bot/screen") + "/api";
const TOKEN = /^#[A-Za-z0-9_-]{24}$/;
const REPORT_MS = 10000;
let token = TOKEN.test(window.location.hash) ? window.location.hash.slice(1) : null;

const root = document.getElementById("screen");
const lead = document.getElementById("screenLead");

let page = null;      // whose page this is and the stream to use, from the bot
let vdo = null;       // the frame now on the page
let sharing = false;  // the picture is going out
let timer = null;
const viewers = new Set();

const status = el("p", "pic-message");
status.setAttribute("role", "status");
const stopButton = el("button", "btn", "Stop sharing");
stopButton.type = "button";
stopButton.addEventListener("click", () => stopped("You've stopped sharing."));
const holder = el("div", "vdo-holder");

// Whether people can hear it, and a boost for a game that plays quietly. The
// boost is always there, sharing or not (owner's request).
const IDLE = "Makes a quiet game louder for people watching. Change it any time.";
const MAX_BOOST = 100;
const soundText = el("span", "muted", IDLE);
const boost = el("input");
boost.type = "range";
boost.min = "0";
boost.max = "100";
try { boost.value = localStorage.getItem("shareBoost") || "0"; } catch { boost.value = "0"; /* storage blocked */ }
boost.setAttribute("aria-label", "Boost sound");
const boostText = el("output");
// The player and everything that controls it, in one panel.
const panel = el("div", "card screen-panel", holder,
  el("div", "screen-row", status, stopButton),
  el("div", "screen-row",
    el("div", "screen-sound", icon("volume-2"), el("div", null, el("strong", null, "Boost sound"), soundText)),
    el("div", "screen-boost", boost, boostText)));
let loudest = 0; // lately, before the boost
let heard = 0;   // how many times the frame has said how loud it is
let latest;      // the last thing it said, which may be before the share counts as started
const boostBy = () => MAX_BOOST ** (Number(boost.value) / 100); // even steps to the ear
function sendBoost() {
  boostText.textContent = "×" + (boostBy() < 10 ? boostBy().toFixed(1) : Math.round(boostBy()));
  if (vdo && sharing) vdo.send({ mandemBoost: boostBy() });
}
boost.addEventListener("input", () => {
  try { localStorage.setItem("shareBoost", boost.value); } catch { /* not remembered, that's fine */ }
  sendBoost();
});
sendBoost();
function sound(peak) {
  latest = peak;
  if (!sharing) return;
  let text;
  if (peak === null) {
    loudest = 0;
    heard = 0;
    text = /Firefox/.test(navigator.userAgent)
      ? "No sound: Firefox can't share it. Use Chrome or Edge if you want people to hear it."
      : "No sound is being shared. To add it, press Switch window or tab, pick a window or tab rather than the whole screen, and turn on the sound option.";
  } else {
    loudest = Math.max(peak, loudest * 0.9);
    heard += 1;
    if (heard < 5) text = "Checking the sound…";
    else if (loudest < 0.0001) text = "Sound is on, but what you're sharing isn't playing any right now.";
    else if (loudest * boostBy() < 0.05) text = "Sound is on, but very quiet for people watching. Turn up Boost sound, or the volume in the game itself.";
    else text = "Sound is on, and people watching can hear it.";
  }
  if (soundText.textContent !== text) soundText.textContent = text;
}
const note = (picture, title, text) => el("div", "card perk-card", el("h3", null, icon(picture), title), el("p", "muted", text));
const notes = el("section", null, el("h2", null, "How it works"), el("div", "screen-notes",
  note("monitor-up", "Sharing", "Press the green button, then pick a window or your whole screen. To show something else, press Switch window or tab: the link stays the same. Leave this page open while you share."),
  note("eye", "What people see", "Anything in what you pick can be seen, messages included. One window is safest."),
  note("volume-2", "Sound", "Use Chrome or Edge, and leave the sound option on when you pick a window or tab. Only that app or tab is heard, so don't pick TeamSpeak. The whole screen has no sound, as it would play everyone's voices back to them."),
  note("shield", "Privacy", "Nobody watching can see your IP address, and you can't see theirs.")));

async function call(path, body, keepalive = false) {
  const res = await fetch(API + path, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    keepalive,
    headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (res.status === 404) return { gone: true };
  if (!res.ok) throw new Error("The bot answered " + res.status);
  return res.json();
}

function say(text, kind = "") {
  status.textContent = text;
  status.className = "pic-message " + kind;
  stopButton.hidden = !sharing;
  if (!sharing) {
    latest = undefined;
    loudest = 0;
    heard = 0;
    soundText.textContent = IDLE;
  }
}

function ended() {
  sharing = false;
  clearInterval(timer);
  if (vdo) vdo.close();
  vdo = null;
  page = null;
  lead.textContent = "Your own page for sharing your screen in TeamSpeak.";
  fill(root, notice("This link has ended", "Send the bot !screenshare in TeamSpeak and it'll send you a new one."));
}

// A fresh frame on the bot's next stream, ready to share.
function ready() {
  sharing = false;
  clearInterval(timer);
  viewers.clear();
  if (vdo) vdo.close();
  vdo = shareFrame(page.stream, onEvent);
  holder.replaceChildren(vdo.frame);
}

function live() {
  const n = viewers.size;
  say("You're sharing. The link is in your channel. " + (n === 0 ? "Nobody is watching yet." : n + (n === 1 ? " person is" : " people are") + " watching."), "good");
}

function onEvent(action, value, id) {
  if (action === "mandem-sound") return sound(typeof value === "number" ? value : null);
  if (action === "screen-share-state" && value === true && !sharing) {
    sharing = true;
    vdo.send({ mandemSharing: true }); // shows the button to swap windows
    sendBoost();
    if (latest !== undefined) sound(latest);
    say("Starting…");
    report();
    timer = setInterval(report, REPORT_MS);
  } else if ((action === "screen-share-state" && value === false) || action === "hungup") {
    if (sharing) stopped("You've stopped sharing.");
  } else if (action === "push-connection" && id) {
    if (value) viewers.add(id);
    else viewers.delete(id);
    if (sharing && page.sharing) live();
  }
}

// Tells the bot this share is still going. Its answer says if it isn't: the
// stream has moved on when someone stopped it from TeamSpeak.
async function report() {
  const stream = page.stream.id;
  try {
    const answer = await call("/report", { stream, sharing: true });
    if (!sharing || !page || page.stream.id !== stream) return;
    if (answer.gone || !answer.page) return ended();
    page = answer.page;
    if (answer.message || page.stream.id !== stream) {
      ready();
      say(answer.message || "Your share was stopped from TeamSpeak.", "bad");
    } else if (page.sharing) live();
  } catch {
    if (sharing && !page.sharing) say("Can't reach the bot, so no link has been posted yet. Trying again.", "bad");
  }
}

async function stopped(text) {
  const stream = page.stream.id;
  sharing = false;
  clearInterval(timer);
  if (vdo) vdo.close();
  vdo = null;
  say(text, "good");
  try {
    const answer = await call("/report", { stream, sharing: false });
    if (answer.gone || !answer.page) return ended();
    page = answer.page;
    ready();
    say(text + " Press the green button to share again.", "good");
  } catch {
    say(text + " Refresh the page to share again.", "good");
  }
}

async function load() {
  if (!token) return ended();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    fill(root, notice("This browser can't share a screen", "Open the link in Chrome, Edge or Firefox on a computer."));
    return;
  }
  try {
    const answer = await call("/me");
    if (answer.gone) return ended();
    page = answer;
    lead.textContent = "Sharing as " + page.nickname + ".";
    if (page.sharing) {
      // Refreshed in the middle of a share, which ended it here: end it at the bot too.
      const cleared = await call("/report", { stream: page.stream.id, sharing: false });
      if (cleared.gone || !cleared.page) return ended();
      page = cleared.page;
    }
    fill(root, panel, notes);
    ready();
    say("You're not sharing yet.");
  } catch {
    fill(root, notice("Can't reach the bot right now", "Refresh the page in a minute."));
  }
}

window.addEventListener("pagehide", () => {
  if (sharing && page) call("/report", { stream: page.stream.id, sharing: false }, true).catch(() => {});
});
// A newer link opened in this same tab changes only the part after #.
window.addEventListener("hashchange", () => {
  if (!TOKEN.test(window.location.hash)) return;
  token = window.location.hash.slice(1);
  load();
});
load();
