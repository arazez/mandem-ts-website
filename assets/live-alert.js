// While anyone is streaming or playing chess: a pulsing red dot on the navbar's
// "Live now" link (and on the phone menu button), plus a slim strip under the
// navbar for each: "Name is live right now!" or "Name + 2 more are live right
// now!" (Name picked at random), and "Name (white) & Name (black) are playing
// chess right now!".
// Streamers come from live.json, which lists only those who opted in with
// !twitch show; chess games come from the bot and are asked for every minute.
// One person with a Twitch link, or one game: the button goes straight there.
// Otherwise it goes to the Live now page, which doesn't get the strips (it
// lists everything).
// The cross hides a strip for this browser tab until someone else goes live or
// another game starts.
// Loaded by layout.js on every page.
import { loadLive, watchChess } from "./data.js";
import { el, icon, link } from "./ui.js";

const HIDDEN_KEY = "liveAlertHidden";
const CHESS_HIDDEN_KEY = "chessAlertHidden";

function recall(key) {
  try { return sessionStorage.getItem(key) || ""; } catch (err) { return ""; /* storage blocked: show it */ }
}

function remember(key, value) {
  try { sessionStorage.setItem(key, value); } catch (err) { /* not remembered, that's fine */ }
}

export function showLiveAlert(nav, current) {
  // Which of the two has something on; the dot shows while either does.
  const on = { streams: false, chess: false };
  const setDot = (what, isOn) => {
    on[what] = isOn;
    const any = on.streams || on.chess;
    nav.classList.toggle("has-live", any);
    const navLink = nav.querySelector('.nav-links a[href="/live"]');
    if (!navLink || navLink.classList.contains("is-live") === any) return;
    navLink.classList.toggle("is-live", any);
    if (any) navLink.append(el("span", "rec-dot"), el("span", "visually-hidden", " (something is live)"));
    else navLink.querySelectorAll(".rec-dot, .visually-hidden").forEach((n) => n.remove());
  };

  // Always streams above chess, whichever answers first.
  const streams = el("div");
  const chess = el("div");
  nav.after(streams, chess);
  showStreams(streams, current, setDot);
  showChess(chess, current, setDot);
}

function strip(text, cta, onClose) {
  const close = el("button", "live-alert-close", icon("x"));
  close.type = "button";
  close.setAttribute("aria-label", "Hide this message");
  const bar = el("div", "live-alert",
    el("div", "wrap", el("span", "rec-dot"), text, cta, close));
  bar.setAttribute("role", "status");
  close.addEventListener("click", () => {
    bar.remove();
    onClose();
  });
  return bar;
}

async function showStreams(place, current, setDot) {
  const res = await loadLive();
  if (res.status !== "ok" || !res.data.live.length) return;
  const live = res.data.live;
  setDot("streams", true);

  if (current === "live") return;
  // Remembered per set of streamers, so a new one brings the strip back.
  const who = live.map((s) => s.name).sort().join("\n");
  if (recall(HIDDEN_KEY) === who) return;

  // A different streamer is named each time a page loads, so nobody is always first.
  const first = live[Math.floor(Math.random() * live.length)];
  const more = live.length - 1;
  const text = el("span", "live-alert-text",
    el("strong", null, first.name),
    more ? " + " + more + " more are live right now!" : " is live right now!");
  const cta = more === 0 && first.twitch
    ? link("https://twitch.tv/" + first.twitch, "live-alert-cta", "Watch on Twitch")
    : link("/live", "live-alert-cta", more ? "See who's live" : "Watch now");
  place.append(strip(text, cta, () => remember(HIDDEN_KEY, who)));
}

function showChess(place, current, setDot) {
  let bar = null;
  let shown = "";
  watchChess((res) => {
    // Couldn't ask the bot: show no games rather than ones that may be over.
    const games = res.status === "ok" ? res.data : [];
    setDot("chess", games.length > 0);
    if (current === "live") return;

    // Hidden per game, so one ending doesn't bring the strip back but a new one does.
    const hidden = recall(CHESS_HIDDEN_KEY).split(" ");
    const ids = games.map((g) => g.id);
    const now = ids.every((id) => hidden.includes(id)) ? "" : ids.join(" ");
    if (now === shown) return; // the same games: leave it be, so screen readers don't repeat it
    shown = now;
    if (bar) bar.remove();
    bar = null;
    if (!now) return;

    const more = games.length - 1;
    const text = el("span", "live-alert-text",
      el("strong", null, games[0].white), " (white) & ", el("strong", null, games[0].black), " (black)",
      " are playing chess right now!",
      more ? " (+ " + more + " more " + (more === 1 ? "game" : "games") + ")" : null);
    const cta = more
      ? link("/live", "live-alert-cta", "See all games")
      : link("https://lichess.org/game/" + games[0].id, "live-alert-cta", "Click to watch");
    bar = strip(text, cta, () => {
      remember(CHESS_HIDDEN_KEY, now);
      shown = "";
      bar = null;
    });
    place.append(bar);
  });
}
