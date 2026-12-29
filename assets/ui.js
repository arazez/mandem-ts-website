// Small page helpers shared by every page.
// Names come from TeamSpeak chat: always insert them with el() / textContent,
// never as HTML.

import { ukToday, formatDateOnly, formatUkMoment } from "./time.js";

// el("p", "muted", "text") → <p class="muted">text</p>. Children may be
// elements or strings (strings become text, never HTML).
export function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  children.forEach((c) => {
    if (c === null || c === undefined || c === false) return;
    node.append(typeof c === "string" || typeof c === "number" ? String(c) : c);
  });
  return node;
}

export function link(href, className, ...children) {
  const a = el("a", className, ...children);
  a.href = href;
  if (/^https?:/.test(href)) {
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  return a;
}

// An icon or logo from assets/icons.svg, the size and colour of the text beside it.
export function icon(name, className) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "icon" + (className ? " " + className : ""));
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(NS, "use");
  use.setAttribute("href", "/assets/icons.svg#" + name);
  svg.append(use);
  return svg;
}

// Friendly message boxes.
export function notice(title, text) {
  return el("div", "notice", el("strong", null, title), text);
}

export function loadFailed() {
  return notice("Couldn't load the latest info", "Please try refreshing in a minute.");
}

export function comingSoon(what) {
  return notice("Coming soon", what);
}

// An on/off switch, such as the game pages' Sound: the label stays the same
// and the slider says On or Off, so it always shows the state, never the
// action. Its knob and colour move too, but the words carry the meaning.
export function toggleSwitch(label, on, onChange, title) {
  const button = el("button", "switch" + (on ? " on" : ""), el("span", "switch-label", label),
    el("span", "switch-track", el("span", "switch-knob"), el("span", "switch-state", on ? "On" : "Off")));
  button.type = "button";
  button.setAttribute("role", "switch");
  button.setAttribute("aria-checked", String(on));
  if (title) button.title = title;
  button.addEventListener("click", () => onChange(!on));
  return button;
}

// Replace a container's contents.
export function fill(container, ...children) {
  container.replaceChildren(...children.filter(Boolean));
}

const CURRENCY_SYMBOLS = { GBP: "£", USD: "$", EUR: "€" };

export function formatMoney(amount, currency) {
  const symbol = CURRENCY_SYMBOLS[currency] || currency + " ";
  const rounded = Math.round(amount * 100) / 100;
  return symbol + (rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(2));
}

// --- Local testing switches ----------------------------------------------------
// ?preview=... and ?demo=... only work on file:// or localhost, so a shared
// link can't put donate buttons up on the live site while donations are closed.
export function isLocal() {
  const h = window.location.hostname;
  return window.location.protocol === "file:" || h === "localhost" || h === "127.0.0.1" || h === "[::1]";
}

export function queryParam(name) {
  return isLocal() ? new URLSearchParams(window.location.search).get(name) : null;
}

// --- One person's perks, a table cell each (Perks page) -----------------------
function weeks(n) {
  return n + (n === 1 ? " week" : " weeks");
}

function weeksCell(left, until, now) {
  const running = until && until > now;
  if (!running && !(left > 0)) return el("span", "perk-none", "–");
  return el("span", null,
    running ? el("span", "perk-ready", "Running until " + formatUkMoment(until, now)) : el("span", "perk-weeks", weeks(left)),
    running && left > 0 ? el("span", "perk-more", "then " + weeks(left)) : null);
}

function muteCell(mute, now) {
  if (mute === true || (typeof mute === "string" && mute <= ukToday(now))) return el("span", "perk-ready", "Ready");
  if (typeof mute === "string") return "Back " + formatDateOnly(mute, "short");
  return el("span", "perk-none", "–");
}

export function perkCells(p, now = new Date()) {
  return [weeksCell(p.banner, p.bannerUntil, now), weeksCell(p.modal, p.modalUntil, now), muteCell(p.mute, now)];
}

export function updatedNote(prefix, dateOnly) {
  return dateOnly ? prefix + " " + formatDateOnly(dateOnly) + "." : "";
}
