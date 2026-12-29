// Sharing page for pictures (!pic). The bot sends each person a private link,
// mandem.arazez.com/pic#<token>; the token after # never reaches GitHub.
// Whatever they paste, drop or choose here goes to the bot, which posts a
// link to it in the channel they're in and deletes it after a day.
// Every picture is redrawn before it's sent, so hidden details such as where
// a photo was taken never leave this computer. It goes as a PNG, or a JPEG if
// it was one: the only two kinds the bot takes.
// Local testing: ?api=http://localhost:39365/uno/pics (the bot's
// UNO_WEB_ORIGINS must then include this page's address).
import { el, fill, link, notice, queryParam } from "./ui.js";
import { formatUkMoment } from "./time.js";

const API = (queryParam("api") || "https://breakfastchief.baron.usbx.me/uno/pics") + "/api";
const TOKEN = /^#[A-Za-z0-9_-]{24}$/;
let token = TOKEN.test(window.location.hash) ? window.location.hash.slice(1) : null;

const root = document.getElementById("pic");
const lead = document.getElementById("picLead");

let page = null;     // whose page this is and their pictures, from the bot
let sending = null;  // { name, percent } while one is on its way
let message = null;  // { good, text }: what became of the last one
const queue = [];    // files waiting their turn: the bot takes one at a time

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
function upload(blob) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", API + "/share");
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

function add(files) {
  if (!page || !files.length) return;
  queue.push(...files);
  if (!sending) sendAll();
}

async function sendAll() {
  message = null;
  let shared = 0;
  let problem = null;
  while (queue.length && token) {
    const file = queue.shift();
    sending = { percent: 0 };
    render();
    try {
      const answer = await upload(await prepare(file));
      if (answer.gone) {
        queue.length = 0;
        page = null;
      } else {
        page = answer.page;
        if (answer.message) throw new Error(answer.message);
        shared += 1;
      }
    } catch (error) {
      // One bad picture doesn't stop the rest; no connection does.
      problem = error.message;
      if (error.offline) queue.length = 0;
    }
    const posted = shared === 1 ? "Posted in your channel." : shared + " pictures posted in your channel.";
    if (problem) message = { good: false, text: shared ? posted + " But not all of them: " + problem : problem };
    else if (shared) message = { good: true, text: posted };
  }
  sending = null;
  render();
}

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

function render() {
  if (!page) {
    lead.textContent = "Your own page for sharing screenshots in TeamSpeak.";
    fill(root, notice("This link has ended", "Send the bot !pic in TeamSpeak and it'll send you a new one."));
    return;
  }
  lead.textContent = "Sharing as " + page.nickname + ". Keep this page open for next time.";

  const choose = el("button", "btn btn-outline", "Choose a picture");
  choose.type = "button";
  choose.disabled = Boolean(sending);
  choose.addEventListener("click", () => chooser.click());
  const zone = el("div", "card pic-zone",
    el("p", "pic-big", sending ? (sending.percent < 100 ? "Sending… " + sending.percent + "%" : "Posting…") : "Press Ctrl+V to share"),
    el("p", "muted", "Take a screenshot with Win+Shift+S, then paste it here. It's posted straight away in the channel you're in."),
    choose);
  zone.setAttribute("aria-live", "polite");

  const said = message && el("p", "pic-message " + (message.good ? "good" : "bad"), message.text);
  if (said) said.setAttribute("role", "status");

  const list = el("ul", "pic-list");
  page.pictures.filter((p) => /^[A-Za-z0-9_-]{24}$/.test(p.id)).forEach((p) => {
    const button = el("button", "btn btn-outline", "Delete");
    button.type = "button";
    button.setAttribute("aria-label", "Delete picture " + p.number);
    button.addEventListener("click", () => {
      button.disabled = true;
      remove(p.number);
    });
    const open = link("/picture#" + p.id, null, "Picture " + p.number);
    open.target = "_blank";
    list.append(el("li", null, el("span", null, open, " ", el("span", "muted", "shared " + formatUkMoment(new Date(p.sharedAt)))), button));
  });
  const yours = page.pictures.length > 0 && el("section", "pic-yours", el("h2", null, "Your pictures"), list,
    el("p", "muted small", "Each one is deleted a day after you shared it. Anyone with its link can see it until then."));

  fill(root, zone, said, yours);
}

document.addEventListener("paste", (e) => {
  if (!page) return;
  const files = [...(e.clipboardData ? e.clipboardData.files : [])];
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
  load();
});
load();
