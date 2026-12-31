// Sharing page for screens (!screenshare). The bot sends each person a private
// link, mandem.arazez.com/screen#<token>; the token never reaches GitHub.
// VDO.Ninja's frame does the sharing (vdo.js). This page tells the bot when it
// really starts, so a link to watch goes in the channel or privately to the
// people picked here, and when it stops.
// When the picture stops, for whatever reason, the bot only pauses the share:
// the link waits a while, for the same people, and the next share from here
// carries it on (owner's request). "End for everyone" ends the link.
// The picture is a new stream each time: the bot hands out the next one.
// Local testing: ?api=http://localhost:39365/gunsmoke-bot/screen (see pic.js).
import { el, fill, icon, notice, queryParam } from "./ui.js";
import { button, listed, peoplePicker } from "./people-picker.js";
import { shareFrame } from "./vdo.js";

const API = (queryParam("api") || "https://breakfastchief.baron.usbx.me/gunsmoke-bot/screen") + "/api";
const TOKEN = /^#[A-Za-z0-9_-]{24}$/;
const REPORT_MS = 10000;
const PAUSED = "Paused. Press the green button to carry on: people watching stay on the same link.";
const PEOPLE_MS = 10000; // how often the list of who's online is brought up to date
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
stopButton.addEventListener("click", () => stopped());
const endButton = button("btn", "End for everyone", () => stopped(true));
const holder = el("div", "vdo-holder");

const remembered = (key, choices) => {
  try {
    const value = localStorage.getItem(key);
    return choices.includes(value) ? value : choices[0];
  } catch { return choices[0]; /* storage blocked */ }
};
const remember = (key, value) => {
  try { localStorage.setItem(key, value); } catch { /* not remembered, that's fine */ }
};
// Two buttons, one of them on.
function choice(label, options, current, onChange) {
  const buttons = Object.entries(options).map(([value, text]) => {
    const made = button("", text, () => {
      if (made.getAttribute("aria-pressed") === "true") return;
      buttons.forEach((one) => one.setAttribute("aria-pressed", String(one === made)));
      onChange(value);
    });
    made.setAttribute("aria-pressed", String(value === current));
    return made;
  });
  const row = el("div", "version-switch", ...buttons);
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", label);
  return row;
}
const setting = (picture, title, text, control) => el("div", "screen-row",
  el("div", "screen-sound", icon(picture), el("div", null, el("strong", null, title), text)), control);

// What the picture is tuned for (vdo.js). It can change while sharing.
const QUALITY_TEXT = {
  games: "Smooth when the picture moves fast, at 720p.",
  videos: "Sharper, at 1080p. Best for YouTube and films.",
};
let quality = remembered("shareQuality", ["games", "videos"]);
const qualityText = el("span", "muted", QUALITY_TEXT[quality]);
const qualityRow = setting("monitor-up", "Picture quality", qualityText, choice("Picture quality", { games: "Games", videos: "Videos" }, quality, (value) => {
  quality = value;
  remember("shareQuality", value);
  qualityText.textContent = QUALITY_TEXT[value];
  if (vdo) vdo.setQuality(value);
  if (page && page.sharing) report();
}));

// Who gets the link to watch. Chosen before sharing; once it's going, it can
// be sent to more people. Nobody picked means nobody gets it: a share meant
// for some people must never end up in the channel.
let audience = remembered("shareWith", ["channel", "people"]);
let resuming = false; // this share carries on a paused one, for whoever has its link
let sendTo;          // this share's: undefined until chosen, null for the channel, or a list of ids
let inviting = false;
let trouble = "";    // who didn't get the link, or why it wasn't sent: stays until the next try
let adding = false;  // "Send to more people" is open
const whoText = el("span", "muted");
const whoSwitch = choice("Who can watch", { channel: "My channel", people: "People I pick" }, audience, (value) => {
  audience = value;
  remember("shareWith", value);
  showWho();
  if (value === "people") picker.refresh();
});
const more = button("btn", "Send to more people", () => {
  adding = !adding;
  showWho();
  if (adding) picker.refresh();
});
const picker = peoplePicker({
  ask: () => (page && token ? call("/people") : null),
  onChannel: () => sendLink(null),
  onPeople: (people) => sendLink([...people.keys()], people),
  onGone: () => ended(),
  onPick: () => showWho(),
});
const pickerBox = el("div", "screen-people", picker.root);
const whoBox = el("div", null, setting("eye", "Who can watch", whoText, el("div", "screen-who", whoSwitch, more)), pickerBox);

const paused = () => Boolean(!sharing && page && page.pauseLeftMs != null && page.sentTo);
const going = () => Boolean(sharing && page && page.sharing && page.sentTo);
// "Dave and Eve", or how many when that's shorter.
const namesOf = (people) => (people.length > 4 ? people.length + " people" : listed(people.map((p) => p.nickname)));

function showWho() {
  const live = going();
  const waiting = paused();
  const sent = live || waiting ? page.sentTo : { channel: false, people: [] };
  whoSwitch.hidden = sharing || waiting; // the paused link is only for those who have it
  more.hidden = !live;
  more.textContent = adding ? "Done" : "Send to more people";
  more.setAttribute("aria-expanded", String(adding));
  // Shared with nobody yet: the list stays open until someone is sent it.
  const undecided = sharing && !resuming && sendTo === undefined;
  pickerBox.hidden = waiting ? true : sharing ? !(undecided || (live && adding)) : audience !== "people";
  // A private share must not look one click away from the channel.
  picker.set({ channel: sharing && !sent.channel, send: sharing, quiet: audience === "people", busy: inviting, has: sent.people.map((p) => p.id) });
  let text;
  if (live) {
    text = sent.channel ? "The link is in your channel" + (sent.people.length ? ", and sent to " + namesOf(sent.people) : "") + "."
      : "Private: only " + namesOf(sent.people) + (sent.people.length === 1 ? " has" : " have") + " been sent the link.";
  } else if (waiting) {
    const minutes = Math.max(1, Math.ceil(page.pauseLeftMs / 60000));
    text = (sent.channel ? "The link in your channel" + (sent.people.length ? ", also sent to " + namesOf(sent.people) + "," : "") : "Private: the link sent to " + namesOf(sent.people)) +
      " keeps working for " + minutes + (minutes === 1 ? " more minute." : " more minutes.") + " To choose again who can watch, press End for everyone first.";
  } else if (undecided) text = "Nobody has the link yet. Pick who gets it.";
  else if (audience === "channel") text = "The bot posts the link in your channel's chat when you start.";
  else if (picker.picked.size) text = "The bot messages " + namesOf([...picker.picked.values()].map((nickname) => ({ nickname }))) + " the link when you start. Nothing is posted in your channel.";
  else text = "Pick people below. The bot messages them the link when you start, and posts nothing in your channel.";
  if (whoText.textContent !== text) whoText.textContent = text;
}
setInterval(() => {
  if (page && !pickerBox.hidden && !inviting && !document.hidden) picker.refresh();
}, PEOPLE_MS);

// People asked for who didn't get it.
function missedNote(people) {
  const got = new Set(page.sentTo ? page.sentTo.people.map((p) => p.id) : []);
  const missed = [...people].filter(([id]) => !got.has(id)).map(([, name]) => name);
  return missed.length ? listed(missed) + " didn't get it: they've left, or are in a locked channel." : "";
}

// From the list while sharing: the first ones sent it, or more.
async function sendLink(to, people = new Map()) {
  if (!sharing || inviting) return;
  if (!page.sharing) {
    sendTo = to;
    showWho();
    return report();
  }
  const stream = page.stream.id;
  inviting = true;
  showWho();
  trouble = "";
  try {
    const answer = await call("/invite", to ? { stream, to } : { stream });
    inviting = false;
    if (!sharing || !page || page.stream.id !== stream) return showWho();
    if (answer.gone || !answer.page) return ended();
    page = answer.page;
    trouble = answer.message || missedNote(people);
    page.sentTo?.people.forEach((p) => picker.picked.delete(p.id));
    if (!answer.message) adding = false;
  } catch {
    inviting = false;
    trouble = "Can't reach the bot, so the link wasn't sent. Try again.";
  }
  showWho();
  if (page.sharing) live();
}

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
const panel = el("div", "card screen-panel", whoBox, qualityRow, holder,
  el("div", "screen-row", status, el("div", "screen-ends", stopButton, endButton)),
  setting("volume-2", "Boost sound", soundText, el("div", "screen-boost", boost, boostText)));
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
  note("monitor-up", "Sharing", "Choose who can watch, press the green button, then pick a window or your whole screen. To show something else, press Switch window or tab. If your picture stops, the link waits 30 minutes for you to share again. Leave this page open while you share."),
  note("eye", "What people see", "Anything in what you pick can be seen, messages included. One window is safest."),
  note("volume-2", "Sound", "Use Chrome or Edge, and leave the sound option on when you pick a window or tab. Only that app or tab is heard, so don't pick TeamSpeak. The whole screen has no sound, as it would play everyone's voices back to them."),
  note("shield", "Privacy", "Nobody watching can see your IP address, and you can't see theirs. Anyone who has a link to watch can pass it on.")));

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
  endButton.hidden = !(going() || paused());
  showWho();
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
  resuming = false;
  clearInterval(timer);
  if (paused()) timer = setInterval(checkPaused, REPORT_MS);
  viewers.clear();
  adding = false;
  sendTo = undefined;
  trouble = "";
  if (vdo) vdo.close();
  vdo = shareFrame(page.stream, quality, onEvent);
  holder.replaceChildren(vdo.frame);
}

function live() {
  const n = viewers.size;
  say("You're sharing. " + (n === 0 ? "Nobody is watching yet." : n + (n === 1 ? " person is" : " people are") + " watching.") + (trouble && " " + trouble), trouble ? "bad" : "good");
}

function onEvent(action, value, id) {
  if (action === "mandem-sound") return sound(typeof value === "number" ? value : null);
  if (action === "screen-share-state" && value === true && !sharing) {
    resuming = paused();
    sharing = true;
    clearInterval(timer);
    vdo.send({ mandemSharing: true }); // shows the button to swap windows
    vdo.setQuality(quality); // it may have changed since the frame was made
    sendBoost();
    if (latest !== undefined) sound(latest);
    if (resuming) sendTo = undefined;
    else if (audience === "channel") sendTo = null;
    else if (picker.picked.size) sendTo = [...picker.picked.keys()];
    if (sendTo === undefined && !resuming) {
      say("You're sharing, but nobody has the link yet. Pick who gets it at the top.", "bad");
      picker.refresh();
    } else {
      say("Starting…");
      report();
    }
    timer = setInterval(report, REPORT_MS);
  } else if ((action === "screen-share-state" && value === false) || action === "hungup") {
    if (sharing) stopped();
  } else if (action === "push-connection" && id) {
    if (value) viewers.add(id);
    else viewers.delete(id);
    if (sharing && page.sharing) live();
  }
}

// Whoever a private share went to starts out picked for the next one.
function keepPicked() {
  if (!page || !page.sentTo || audience !== "people") return;
  picker.picked.clear();
  page.sentTo.people.forEach((p) => picker.picked.set(p.id, p.nickname));
}

// Tells the bot this share is still going. Its answer says if it isn't: the
// stream has moved on when someone stopped it from TeamSpeak.
async function report() {
  if (sendTo === undefined && !resuming) return; // nobody to send it to yet
  const stream = page.stream.id;
  const first = !page.sharing;
  try {
    const answer = await call("/report", { stream, sharing: true, quality, ...(resuming ? { resume: true } : sendTo ? { to: sendTo } : {}) });
    if (!sharing || !page || page.stream.id !== stream) return;
    if (answer.gone || !answer.page) return ended();
    if (answer.page.stream.id !== stream) keepPicked();
    page = answer.page;
    if (answer.message || page.stream.id !== stream) {
      ready();
      say(answer.message || (paused() ? "This page lost touch with the bot, so your share was paused. Press the green button to carry on." : "Your share was stopped from TeamSpeak."), "bad");
    } else if (page.sharing) {
      if (first) {
        if (sendTo) trouble = missedNote([...picker.picked].filter(([id]) => sendTo.includes(id)));
        page.sentTo?.people.forEach((p) => picker.recent.add(p.id));
        picker.picked.clear();
      }
      live();
    }
  } catch {
    if (sharing && !page.sharing) say("Can't reach the bot, so " + (resuming ? "people can't see it yet" : "the link hasn't been sent yet") + ". Trying again.", "bad");
  }
}

// The countdown, and whether it was ended from TeamSpeak or ran out. The frame
// is left alone: the browser's picker may be open.
async function checkPaused() {
  try {
    const answer = await call("/me");
    if (!paused()) return;
    if (answer.gone) return ended();
    if (answer.sharing) return; // from this same page, open in another tab
    keepPicked();
    const moved = answer.stream.id !== page.stream.id;
    page = answer;
    if (moved) ready();
    if (paused()) return showWho();
    clearInterval(timer);
    say("Your share has ended, so its link no longer works. Press the green button to start a new one.");
    if (audience === "people") picker.refresh();
  } catch { /* the bot is away for a moment */ }
}

// The picture is off. The link waits for it, unless `end`.
async function stopped(end = false) {
  const text = end ? "You've ended your share." : "You've stopped sharing.";
  const stream = page.stream.id;
  keepPicked();
  sharing = false;
  clearInterval(timer);
  if (vdo) vdo.close();
  vdo = null;
  say(text, "good");
  try {
    const answer = await call("/report", { stream, sharing: false, ...(end ? { end } : {}) });
    if (answer.gone || !answer.page) return ended();
    page = answer.page;
    ready();
    if (paused()) say(PAUSED);
    else say(text + (end ? " The link no longer works." : "") + " Press the green button to share again.", "good");
    if (end && audience === "people") picker.refresh();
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
      // Refreshed in the middle of a share, which stopped it here: pause it at the bot too.
      const cleared = await call("/report", { stream: page.stream.id, sharing: false });
      if (cleared.gone || !cleared.page) return ended();
      page = cleared.page;
    }
    fill(root, panel, notes);
    ready();
    say(paused() ? PAUSED : "You're not sharing yet.");
    if (audience === "people") picker.refresh();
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
  sharing = false;
  picker.reset();
  load();
});
load();
