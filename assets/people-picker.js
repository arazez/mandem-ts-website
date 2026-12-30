// Choosing who gets something: everyone in the sharer's channel, or people
// picked from those online. Used by the pages for pictures (pic.js) and for
// sharing a screen (screen.js). The bot leaves people in locked channels off
// the list, and checks again itself when something is sent.
// Names are inserted as text, never HTML.
import { el, fill } from "./ui.js";

const SEARCH_FROM = 9; // people online before the list gets a search box
const GROUPS = ["Sent to before", "In your channel", "Elsewhere on the server"];

export const listed = (names) => names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names.at(-1);

export function button(className, text, onClick) {
  const made = el("button", className, text);
  made.type = "button";
  made.addEventListener("click", onClick);
  return made;
}

// ask() gets the bot's { message, channel, people }, or { gone: true } once the
// page's link has ended, which calls onGone. onChannel() and onPeople(picked)
// send. The parts are made once and kept, so bringing the list up to date
// never takes the focus or what someone is typing.
export function peoplePicker({ ask, onChannel, onPeople, onGone, onPick = () => {} }) {
  const picked = new Map(); // id → nickname of the people chosen
  const recent = new Set(); // ids sent to from this page, listed first next time
  let online = null;        // the bot's answer
  let busy = false;         // something is being sent
  let has = new Set();      // ids of people who already have it, left off the list
  let offer = { channel: true, send: true, quiet: false }; // which of the two buttons to show; quiet: the channel is never the bright one
  let asking = false;

  const channelButton = button("pic-post", null, () => onChannel());
  const or = el("p", "pic-or", "or only people you pick");
  const search = el("input", "pic-search");
  const list = el("div", "pic-people");
  const count = el("span", "muted");
  const clear = button("pic-quiet", "Clear", () => {
    picked.clear();
    changed();
  });
  const send = button("pic-go", "", () => picked.size && onPeople(new Map(picked)));
  const problem = el("p", "pic-message bad");
  search.type = "search";
  search.placeholder = "Find someone";
  search.setAttribute("aria-label", "Find someone");
  search.autocomplete = "off";
  search.addEventListener("input", render);
  search.addEventListener("keydown", (e) => {
    // Enter picks the first match, ready to type the next name.
    if (e.key !== "Enter") return;
    e.preventDefault();
    const first = matches()[0];
    if (!first || !search.value.trim()) return;
    picked.set(first.id, first.nickname);
    search.value = "";
    changed();
  });
  list.setAttribute("role", "group");
  list.setAttribute("aria-label", "People online");
  problem.setAttribute("role", "status");
  const foot = el("div", "pic-foot", el("div", "pic-count", count, " ", clear), send);
  const choices = el("div", "pic-choices", channelButton, or, search, list, foot);
  const root = el("div", null, problem, choices);

  const everyone = () => (online ? online.people : []).filter((p) => !has.has(p.id));
  const groupOf = (p) => recent.has(p.id) ? 0 : p.here ? 1 : 2;

  function matches() {
    const typed = search.value.trim().toLowerCase();
    return everyone()
      .filter((p) => p.nickname.toLowerCase().includes(typed))
      .sort((a, b) => groupOf(a) - groupOf(b)); // the bot sends them by name, and a sort keeps that
  }

  function changed() {
    render();
    onPick();
  }

  function render() {
    const refused = online && online.message;
    problem.hidden = !refused;
    problem.textContent = refused || "";
    choices.hidden = Boolean(refused);
    const channel = online && online.channel;
    const others = channel ? channel.others : 0;
    const there = others === 0 ? "nobody else there now" : others === 1 ? "1 other person there" : others + " other people there";
    channelButton.hidden = or.hidden = !offer.channel;
    // Once someone is picked, their button is the bright one.
    channelButton.className = "pic-post" + (picked.size || offer.quiet ? " quiet" : "");
    channelButton.disabled = busy || !channel;
    fill(channelButton, el("strong", null, "Post in channel"), " ", el("span", null, channel ? channel.name + " · " + there : "Checking who's there…"));

    const all = everyone();
    search.hidden = all.length < SEARCH_FROM && !search.value;
    const focused = list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    const found = matches();
    const groups = GROUPS.map((title, i) => {
      const people = found.filter((p) => groupOf(p) === i);
      if (!people.length) return null;
      const names = el("div", "pic-group", ...people.map(personButton));
      names.setAttribute("role", "group");
      names.setAttribute("aria-label", title);
      return el("div", null, el("h3", null, title), names);
    });
    fill(list, ...(found.length ? groups : [el("p", "muted", !online ? "Loading…" : all.length ? "Nobody online by that name." : "Nobody else is online right now.")]));
    if (focused) [...list.querySelectorAll("button")].find((one) => one.dataset.id === focused)?.focus();

    const names = [...picked.values()];
    foot.hidden = !all.length;
    count.textContent = names.length ? names.length + " picked" : "People in a locked channel aren't listed.";
    clear.hidden = !names.length;
    clear.disabled = busy;
    send.hidden = !offer.send;
    send.textContent = !names.length ? "Send" : "Send to " + (names.length > 3 ? names.length + " people" : listed(names));
    send.disabled = busy || !names.length;
  }

  function personButton(p) {
    const on = picked.has(p.id);
    const badge = el("span", "pic-badge", on ? "✓" : (p.nickname.match(/[\p{L}\p{N}]/u) || [[...p.nickname][0]])[0]);
    badge.setAttribute("aria-hidden", "true");
    const made = button("pic-person" + (on ? " on" : ""), null, () => {
      if (on) picked.delete(p.id);
      else picked.set(p.id, p.nickname);
      changed();
    });
    fill(made, badge, el("span", "pic-name", p.nickname));
    made.dataset.id = p.id;
    made.setAttribute("aria-pressed", String(on));
    made.disabled = busy;
    return made;
  }

  // Brings the list up to date, and drops anyone picked who has left.
  async function refresh() {
    if (asking) return;
    asking = true;
    let answer;
    try {
      answer = await ask();
    } catch {
      answer = online || { message: "Can't reach the bot right now. Trying again.", channel: null, people: [] };
    }
    asking = false;
    if (!answer) return; // the page moved on meanwhile
    if (answer.gone) return onGone();
    online = answer;
    let left = false;
    if (!online.message && !busy) {
      const here = new Set(online.people.map((p) => p.id));
      [...picked.keys()].filter((id) => !here.has(id)).forEach((id) => { left = picked.delete(id); });
    }
    render();
    if (left) onPick();
  }

  render();
  return {
    root, picked, recent, render, refresh,
    // What to offer, whether something is being sent, and who already has it.
    set({ channel = offer.channel, send: sending = offer.send, quiet = offer.quiet, busy: now = busy, has: ids = has }) {
      offer = { channel, send: sending, quiet };
      busy = now;
      has = new Set(ids);
      render();
    },
    focusChannel: () => channelButton.focus(),
    isSearch: (node) => node === search,
    // The ids only work with the link they came with.
    reset() {
      online = null;
      picked.clear();
      recent.clear();
      has = new Set();
      search.value = "";
      render();
    },
  };
}
