// Admin page: the rank switch. Shows only the commands the chosen rank can
// use, going by the role pills in each command's "who" row (fixed page
// text), and hides side-index links to anything hidden. The choice is
// remembered in this browser, and a link like admin?for=super-admin opens
// with that rank picked. Without this script, everything shows.
import { setFilter } from "./commands.js";

const KEY = "admin-rank";
const commands = document.getElementById("commands");
const buttons = document.querySelectorAll(".version-switch button");
const ranks = [...buttons].map((b) => b.dataset.rank);
const count = document.getElementById("rank-count");
const empty = commands.querySelector(".role-empty");

// The ranks that can use each command, by its <dd>.
const canUse = new Map([...commands.querySelectorAll("dd")].map((dd) =>
  [dd, [...dd.querySelectorAll(".role-pill")].map((r) => r.dataset.rank)]));

function show(rank) {
  const fits = (list) => rank === "all" || list.includes(rank);
  setFilter("rank", (c) => fits(canUse.get(c.dd)));
  commands.querySelectorAll("[data-ranks]").forEach((note) => {
    note.hidden = !fits(note.dataset.ranks.split(" "));
  });

  const usable = [...canUse.values()].filter(fits).length;
  empty.hidden = usable > 0;
  count.textContent = rank === "all" ? `${canUse.size} commands` : `${usable} of ${canUse.size} commands`;
  buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.rank === rank)));
}

let start = new URLSearchParams(location.search).get("for");
if (!ranks.includes(start)) {
  try { start = localStorage.getItem(KEY); } catch (err) { /* storage blocked: use the default */ }
}
show(ranks.includes(start) ? start : "all");
document.querySelector(".version-switch").hidden = false;

buttons.forEach((b) => b.addEventListener("click", () => {
  const rank = b.dataset.rank;
  show(rank);
  try { localStorage.setItem(KEY, rank); } catch (err) { /* not remembered, that's fine */ }
  const url = new URL(location.href);
  if (rank === "all") url.searchParams.delete("for");
  else url.searchParams.set("for", rank);
  history.replaceState(null, "", url);
}));
