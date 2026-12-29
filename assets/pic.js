// Sharing page for pictures (!pic). The bot sends each person a private link,
// mandem.arazez.com/pic#<token>; the token after # never reaches GitHub.
// Whatever they paste, drop or choose here waits until they say who gets it:
// everyone in their channel, or people they pick from those online. Then it
// goes to the bot, which sends its link there and deletes it after a day. The
// bot leaves people in locked channels off the list, and checks again itself.
// Every picture is redrawn before it's sent, so hidden details such as where
// a photo was taken never leave this computer. It goes as a PNG, or a JPEG if
// it was one: the only two kinds the bot takes.
// Local testing: ?api=http://localhost:39365/gunsmoke-bot/pics (the bot's
// WEB_ORIGINS must then include this page's address).
import { el, fill, link, notice, queryParam } from "./ui.js";
import { formatUkMoment } from "./time.js";

const API = (queryParam("api") || "https://breakfastchief.baron.usbx.me/gunsmoke-bot/pics") + "/api";
const TOKEN = /^#[A-Za-z0-9_-]{24}$/;
let token = TOKEN.test(window.location.hash) ? window.location.hash.slice(1) : null;

const root = document.getElementById("pic");
const lead = document.getElementById("picLead");

const PEOPLE_MS = 10_000; // how often the list of who's online is brought up to date
const TOUCH = window.matchMedia("(pointer: coarse)").matches; // a phone: nothing to paste with
const SEARCH_FROM = 9;    // people online before the list gets a search box

let page = null;     // whose page this is and their pictures, from the bot
let sending = null;  // { at, of, percent } while pictures are on their way
let message = null;  // { good, text }: what became of the last ones
let waiting = [];    // pictures not sent yet: { blob, url, image }
let online = null;   // the bot's { message, channel, people }
const picked = new Map(); // id → nickname of the people chosen
const recent = new Set(); // ids sent to from this page, listed first next time

const chooser = el("input");
chooser.type = "file";
chooser.accept = "image/*";
chooser.multiple = true;
chooser.hidden = true;
chooser.addEventListener("change", () => {
  add([...chooser.files]);
  chooser.value = "";
});
document.body.append(chooser);

async function call(path, options = {}) {
  const res = await fetch(API + path, { ...options, cache: "no-store", headers: { Authorization: "Bearer " + token } });
  if (res.status === 404) return { gone: true };
  if (!res.ok) throw new Error("The bot answered " + res.status);
  return res.json();
}

// Redraws a picture, which leaves its hidden details behind and turns any
// kind the browser can show into one the bot takes.
async function prepare(file) {
  if (file.type === "image/svg+xml") throw new Error("SVG pictures can't be shared. Take a screenshot of it instead.");
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That isn't a picture your browser can read.");
  }
  const canvas = el("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d");
  if (context) context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const jpeg = file.type === "image/jpeg";
  const blob = context && await new Promise((resolve) => canvas.toBlob(resolve, jpeg ? "image/jpeg" : "image/png", jpeg ? 0.92 : undefined));
  if (!blob) throw new Error("That picture has too many pixels for your browser to prepare.");
  return blob;
}

// XMLHttpRequest, because fetch can't say how much has been sent.
function upload(blob, to) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", API + "/share" + (to ? "?to=" + to.join(",") : ""));
    request.setRequestHeader("Authorization", "Bearer " + token);
    request.setRequestHeader("Content-Type", blob.type);
    request.responseType = "json";
    request.upload.addEventListener("progress", (e) => {
      if (!e.lengthComputable || !sending) return;
      sending.percent = Math.round((e.loaded / e.total) * 100);
      render();
    });
    request.addEventListener("load", () => {
      if (request.status === 404) resolve({ gone: true });
      else if (request.status === 200 && request.response) resolve(request.response);
      else reject(new Error("The bot couldn't take that picture. Try again in a minute."));
    });
    request.addEventListener("error", () => reject(Object.assign(new Error("Can't reach the bot. Check your connection and try again."), { offline: true })));
    request.send(blob);
  });
}

async function add(files) {
  if (!page || !files.length) return;
  const first = !waiting.length;
  message = null;
  for (const file of files) {
    try {
      const blob = await prepare(file);
      const url = URL.createObjectURL(blob);
      const image = el("img");
      image.src = url;
      waiting.push({ blob, url, image });
    } catch (error) {
      message = { good: false, text: error.message };
    }
  }
  render();
  if (!first || !waiting.length || sending) return;
  await refreshPeople();
  // So Ctrl+V then Enter shares with the channel.
  if (document.activeElement === document.body) picker.channel.focus();
}

function drop(picture) {
  URL.revokeObjectURL(picture.url);
  waiting = waiting.filter((one) => one !== picture);
  if (!waiting.length) picked.clear();
}

const listed = (names) => names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names.at(-1);

// Sends every waiting picture, to the people picked or, without any, to the
// channel. One that fails stays waiting, so it can be tried again.
async function sendAll(people) {
  if (sending || !waiting.length || !token) return;
  const batch = [...waiting];
  const to = people && [...people.keys()];
  const missed = new Set();
  let shared = 0;
  let problem = null;
  message = null;
  for (const [i, picture] of batch.entries()) {
    sending = { at: i + 1, of: batch.length, percent: 0 };
    render();
    try {
      const answer = await upload(picture.blob, to);
      if (answer.gone) {
        page = null;
        break;
      }
      page = answer.page;
      if (answer.message) throw new Error(answer.message);
      (answer.missed || []).forEach((id) => missed.add(id));
      shared += 1;
      drop(picture);
    } catch (error) {
      // One bad picture doesn't stop the rest; no connection does.
      problem = error.message;
      if (error.offline) break;
    }
  }
  sending = null;
  if (shared) {
    const what = batch.length === 1 ? "" : shared + (shared === 1 ? " picture " : " pictures ");
    const got = to && to.filter((id) => !missed.has(id)).map((id) => people.get(id));
    let text = (what || "") + (to ? "sent" + (got.length ? " to " + listed(got) : "") : "posted in your channel") + ".";
    text = text[0].toUpperCase() + text.slice(1);
    if (missed.size) text += " " + listed([...missed].map((id) => people.get(id))) + " didn't get " + (batch.length === 1 ? "it" : "every one") + ": they've left, or are in a locked channel.";
    if (problem) text += " Not all of them went: " + problem;
    message = { good: !problem && !missed.size, text };
    (to || []).forEach((id) => recent.add(id));
  } else if (problem) message = { good: false, text: problem };
  render();
  root.querySelector(".pic-said")?.scrollIntoView({ block: "nearest" }); // on a phone it can be off the screen
  if (waiting.length) refreshPeople();
}

let asking = false;
async function refreshPeople() {
  if (asking || !page || !token) return;
  asking = true;
  try {
    const answer = await call("/people");
    if (answer.gone) page = null;
    else online = answer;
  } catch {
    online = online || { message: "Can't reach the bot right now. Trying again.", channel: null, people: [] };
  }
  asking = false;
  if (online && !online.message) {
    const here = new Set(online.people.map((p) => p.id));
    [...picked.keys()].filter((id) => !here.has(id) && !sending).forEach((id) => picked.delete(id));
  }
  if (page) renderPicker();
  else render();
}
setInterval(() => {
  if (waiting.length && !sending && !document.hidden) refreshPeople();
}, PEOPLE_MS);
document.addEventListener("visibilitychange", () => {
  if (waiting.length && !sending && !document.hidden) refreshPeople();
});

async function remove(number) {
  try {
    const answer = await call("/delete", { method: "POST", body: JSON.stringify({ number }) });
    page = answer.gone ? null : answer.page;
    message = answer.message ? { good: false, text: answer.message } : { good: true, text: "Picture " + number + " is deleted." };
  } catch {
    message = { good: false, text: "Can't reach the bot, so picture " + number + " is still up. Try again." };
  }
  render();
}

// Who gets it. Made once and kept, so a refresh of the list never takes the
// focus or what someone is typing.
const button = (className, text, onClick) => {
  const made = el("button", className, text);
  made.type = "button";
  made.addEventListener("click", onClick);
  return made;
};
const picker = {
  channel: button("pic-post", null, () => sendAll(null)),
  search: el("input", "pic-search"),
  list: el("div", "pic-people"),
  count: el("span", "muted"),
  clear: button("pic-quiet", "Clear", () => {
    picked.clear();
    renderPicker();
  }),
  people: button("pic-go", "", () => picked.size && sendAll(new Map(picked))),
  problem: el("p", "pic-message bad"),
};
picker.search.type = "search";
picker.search.placeholder = "Find someone";
picker.search.setAttribute("aria-label", "Find someone");
picker.search.autocomplete = "off";
picker.search.addEventListener("input", renderPicker);
picker.search.addEventListener("keydown", (e) => {
  // Enter picks the first match, ready to type the next name.
  if (e.key !== "Enter") return;
  e.preventDefault();
  const first = matches()[0];
  if (!first || !picker.search.value.trim()) return;
  picked.set(first.id, first.nickname);
  picker.search.value = "";
  renderPicker();
});
picker.list.setAttribute("role", "group");
picker.list.setAttribute("aria-label", "People online");
picker.problem.setAttribute("role", "status");
picker.foot = el("div", "pic-foot", el("div", "pic-count", picker.count, " ", picker.clear), picker.people);
picker.choices = el("div", "pic-choices",
  picker.channel,
  el("p", "pic-or", "or only people you pick"),
  picker.search, picker.list, picker.foot);
picker.root = el("div", null, picker.problem, picker.choices);

const GROUPS = ["Sent to before", "In your channel", "Elsewhere on the server"];
const groupOf = (p) => recent.has(p.id) ? 0 : p.here ? 1 : 2;

function matches() {
  const typed = picker.search.value.trim().toLowerCase();
  return (online ? online.people : [])
    .filter((p) => p.nickname.toLowerCase().includes(typed))
    .sort((a, b) => groupOf(a) - groupOf(b)); // the bot sends them by name, and a sort keeps that
}

function renderPicker() {
  const busy = Boolean(sending);
  const refused = online && online.message;
  picker.problem.hidden = !refused;
  picker.problem.textContent = refused || "";
  picker.choices.hidden = Boolean(refused);
  const channel = online && online.channel;
  const others = channel ? channel.others : 0;
  const there = others === 0 ? "nobody else there now" : others === 1 ? "1 other person there" : others + " other people there";
  // Once someone is picked, their button is the bright one.
  picker.channel.className = "pic-post" + (picked.size ? " quiet" : "");
  picker.channel.disabled = busy || !channel;
  fill(picker.channel, el("strong", null, "Post in channel"), " ", el("span", null, channel ? channel.name + " · " + there : "Checking who's there…"));

  const everyone = online ? online.people : [];
  picker.search.hidden = everyone.length < SEARCH_FROM && !picker.search.value;
  const focused = picker.list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  const found = matches();
  const groups = GROUPS.map((title, i) => {
    const people = found.filter((p) => groupOf(p) === i);
    if (!people.length) return null;
    const names = el("div", "pic-group", ...people.map((p) => personButton(p, busy)));
    names.setAttribute("role", "group");
    names.setAttribute("aria-label", title);
    return el("div", null, el("h3", null, title), names);
  });
  fill(picker.list, ...(found.length ? groups : [el("p", "muted", !online ? "Loading…" : everyone.length ? "Nobody online by that name." : "Nobody else is online right now.")]));
  if (focused) [...picker.list.querySelectorAll("button")].find((one) => one.dataset.id === focused)?.focus();

  const names = [...picked.values()];
  picker.foot.hidden = !everyone.length;
  picker.count.textContent = names.length ? names.length + " picked" : "People in a locked channel aren't listed.";
  picker.clear.hidden = !names.length;
  picker.clear.disabled = busy;
  picker.people.textContent = !names.length ? "Send" : "Send to " + (names.length > 3 ? names.length + " people" : listed(names));
  picker.people.disabled = busy || !names.length;
}

function personButton(p, busy) {
  const on = picked.has(p.id);
  const badge = el("span", "pic-badge", on ? "✓" : (p.nickname.match(/[\p{L}\p{N}]/u) || [[...p.nickname][0]])[0]);
  badge.setAttribute("aria-hidden", "true");
  const made = button("pic-person" + (on ? " on" : ""), null, () => {
    if (on) picked.delete(p.id);
    else picked.set(p.id, p.nickname);
    renderPicker();
  });
  fill(made, badge, el("span", "pic-name", p.nickname));
  made.dataset.id = p.id;
  made.setAttribute("aria-pressed", String(on));
  made.disabled = busy;
  return made;
}

function render() {
  if (!page) {
    lead.textContent = "Your own page for sharing screenshots in TeamSpeak.";
    fill(root, notice("This link has ended", "Send the bot !pic in TeamSpeak and it'll send you a new one."));
    return;
  }
  lead.textContent = "Sharing as " + page.nickname + ". Keep this page open for next time.";

  const choose = button(waiting.length ? "pic-quiet" : "pic-go", waiting.length ? "+ Add another picture" : "Choose a picture", () => chooser.click());
  choose.disabled = Boolean(sending);
  let zone;
  if (waiting.length) {
    const previews = el("div", "pic-previews", ...waiting.map((picture, i) => {
      picture.image.alt = "Picture " + (i + 1) + " to send";
      const cross = button("pic-remove", "✕", () => {
        drop(picture);
        render();
      });
      cross.setAttribute("aria-label", "Don't send picture " + (i + 1));
      cross.disabled = Boolean(sending);
      return el("div", "pic-preview", picture.image, cross);
    }));
    const progress = sending && (sending.of > 1 ? "Sending " + sending.at + " of " + sending.of + "… " : "Sending… ") + sending.percent + "%";
    const bar = sending && el("div", "progress-bar", el("div", "progress-fill"));
    if (bar) bar.firstChild.style.width = sending.percent + "%";
    zone = el("div", "card pic-tray",
      el("div", "pic-shots", previews, choose),
      el("div", "pic-who", el("h2", null, progress || "Who gets " + (waiting.length === 1 ? "it?" : "these " + waiting.length + "?")), bar, picker.root));
    renderPicker();
  } else {
    zone = el("div", "card pic-zone",
      el("p", "pic-big", ...(TOUCH ? ["Share a picture"] : ["Press ", el("kbd", null, "Ctrl"), " + ", el("kbd", null, "V"), " to share"])),
      el("p", "muted", (TOUCH ? "" : "Take a screenshot with Win+Shift+S, then paste it here, or drop a picture in. ") + "You choose who gets it before it's sent."),
      choose);
  }

  const said = message && el("p", "pic-said " + (message.good ? "good" : "bad"), message.text);
  if (said) said.setAttribute("role", "status");

  const list = el("ul", "pic-list");
  page.pictures.filter((p) => /^[A-Za-z0-9_-]{24}$/.test(p.id)).forEach((p) => {
    const erase = button("pic-quiet pic-delete", "Delete", () => {
      erase.disabled = true;
      remove(p.number);
    });
    erase.setAttribute("aria-label", "Delete picture " + p.number);
    const open = link("/picture#" + p.id, null, "Picture " + p.number);
    open.target = "_blank";
    list.append(el("li", null, el("div", null, open, " ", el("span", "muted", (p.sentTo ? "Sent to " + listed(p.sentTo) : "Posted in a channel") + " · " + formatUkMoment(new Date(p.sharedAt)))), erase));
  });
  const yours = page.pictures.length > 0 && el("section", "pic-yours", el("h2", null, "Your pictures"), list,
    el("p", "muted small", "Each one is deleted a day after you shared it. Anyone with its link can see it until then."));

  fill(root, said, zone, yours);
}

document.addEventListener("paste", (e) => {
  if (!page) return;
  const files = [...(e.clipboardData ? e.clipboardData.files : [])];
  if (!files.length && e.target === picker.search) return; // a name
  e.preventDefault();
  if (files.length) return add(files);
  message = { good: false, text: "There's no picture to paste. Take a screenshot with Win+Shift+S first." };
  render();
});
document.addEventListener("dragover", (e) => {
  e.preventDefault();
  root.classList.add("dragging");
});
document.addEventListener("dragleave", (e) => {
  if (!e.relatedTarget) root.classList.remove("dragging");
});
document.addEventListener("drop", (e) => {
  e.preventDefault();
  root.classList.remove("dragging");
  add([...e.dataTransfer.files]);
});

async function load() {
  if (!token) return render();
  try {
    const answer = await call("/me");
    page = answer.gone ? null : answer;
    render();
  } catch {
    fill(root, notice("Can't reach the bot right now", "Refresh the page in a minute."));
  }
}
// A newer link opened in this same tab changes only the part after #.
window.addEventListener("hashchange", () => {
  if (!TOKEN.test(window.location.hash)) return;
  token = window.location.hash.slice(1);
  message = null;
  online = null;
  picked.clear(); // the ids only work with the link they came with
  recent.clear();
  load();
});
load();
