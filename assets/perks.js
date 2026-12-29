// Perks page: how perks are earned (thresholds from donations.json) and who
// has what right now (perks.json).
import { loadDonations, loadPerks } from "./data.js";
import { el, icon, link, fill, loadFailed, formatMoney, perkCells, updatedNote } from "./ui.js";

function renderEarn(d) {
  const money = (n) => formatMoney(n, d.currency);
  fill(document.getElementById("earnCard"),
    el("ul", "perk-rules",
      el("li", null, el("span", null, el("strong", null, "Every " + money(1)), " you donate gets you 1 week of banner and 1 week of modal.")),
      el("li", null, el("span", null, el("strong", null, money(d.muteMinimum) + " or more"), " also gets you a mute.")),
      el("li", null, el("span", null, el("strong", null, money(d.adminMinimum) + " or more"), " also gets you server admin, the level at the owner's discretion."))
    ),
    el("p", "perk-rules-head", "How weeks work"),
    el("ul", "perk-rules",
      el("li", null, "Your week starts when you send the start command, not when you donate. You can't pause it."),
      el("li", null, "One person holds the banner (or modal) at a time. If it's taken, the bot tells you when it's free."),
      el("li", null, "Banner and modal weeks are separate.")
    ),
    el("p", "perks-foot", "Donations open once a year. ", link("supporters", null, "See Supporters for when."))
  );
}

function renderWho(perks) {
  const card = document.getElementById("whoCard");
  if (perks.perks.length === 0) {
    fill(card, el("p", "muted", "Nobody has perks right now."));
    return;
  }
  const now = new Date();
  fill(card,
    el("div", "table-scroll", el("table", "data perk-table",
      el("thead", null, el("tr", null, ...[["User"], ["Banner", "image"], ["Modal", "message-square"], ["Mute", "volume-x"]].map(([h, picture]) => el("th", null, picture && icon(picture), h)))),
      el("tbody", null, ...perks.perks.map((p) =>
        el("tr", null, el("td", "name", p.name), ...perkCells(p, now).map((cell) => el("td", null, cell))))))),
    el("p", "updated-note", updatedNote("Perks last updated", perks.lastUpdated))
  );
}

try {
  const [donations, perks] = await Promise.all([loadDonations(), loadPerks()]);
  if (donations.status === "ok") renderEarn(donations.data);
  else fill(document.getElementById("earnCard"), loadFailed());
  if (perks.status === "ok") renderWho(perks.data);
  else fill(document.getElementById("whoCard"), loadFailed());
} catch (err) {
  console.error(err);
  fill(document.getElementById("earnCard"), loadFailed());
  fill(document.getElementById("whoCard"), loadFailed());
}
