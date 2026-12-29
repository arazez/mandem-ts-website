// Live now page: everyone in live.json (the bot only lists people who opted
// in with !twitch show), and the chess games being played, kept up to date.
import { loadLive, watchChess } from "./data.js";
import { el, icon, link, fill, loadFailed, comingSoon, notice } from "./ui.js";
import { formatUkMoment } from "./time.js";

const list = document.getElementById("liveList");

function card(s, now) {
  const name = el("span", "live-name", el("span", "live-dot"), s.name);
  const since = s.since ? el("span", "live-since", "Live since " + formatUkMoment(s.since, now)) : el("span", "live-since");
  // twitch is only set when it's a safe login (checked in data.js).
  const watch = s.twitch
    ? link("https://twitch.tv/" + s.twitch, "twitch-link", icon("twitch"), "Watch on Twitch")
    : null;
  return el("li", "live-card", name, since, watch);
}

const chessList = document.getElementById("chessList");

function chessCard(g, now) {
  const players = el("span", "live-name", el("span", "live-dot"), g.white + " vs " + g.black);
  const clock = g.minutes
    ? g.minutes + (g.minutes === 1 ? " minute" : " minutes") + " each" + (g.increment ? " + " + g.increment + "s a move" : "")
    : null;
  const since = g.since ? "started " + formatUkMoment(g.since, now) : null;
  return el("li", "live-card", players,
    el("span", "live-since", g.white + " has white", el("br"), [clock, since].filter(Boolean).join(", ")),
    // The id is checked in data.js.
    link("https://lichess.org/game/" + g.id, "chess-link", icon("lichess"), "Watch on Lichess"));
}

watchChess((res) => {
  if (res.status !== "ok") {
    fill(chessList, notice("Chess games can't be shown right now", "Check back in a few minutes."));
    return;
  }
  const now = new Date();
  fill(chessList, res.data.length
    ? el("ul", "live-list", ...res.data.map((g) => chessCard(g, now)))
    : notice("No chess games right now", "Start one in TeamSpeak: send the bot !chess and someone's name."));
});

try {
  const res = await loadLive();
  if (res.status === "missing") {
    fill(list, comingSoon("Soon you'll see who from the server is streaming on Twitch right now."));
  } else if (res.status !== "ok") {
    fill(list, loadFailed());
  } else {
    const now = new Date();
    const live = res.data.live;
    fill(list, live.length
      ? el("ul", "live-list", ...live.map((s) => card(s, now)))
      : notice("Nobody's streaming right now", "Check back later, or hop on the server and say hi."));
    // The bot only saves the file when someone starts or stops, so with nobody
    // live the date would just look old.
    if (live.length && res.data.updatedAt) {
      document.getElementById("liveUpdated").textContent = "Updated " + formatUkMoment(res.data.updatedAt, now) + ".";
    }
  }
} catch (err) {
  console.error(err);
  fill(list, loadFailed());
}
