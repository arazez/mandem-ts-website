// Leaderboards page: trivia, Uno and chess top 10s from leaderboards.json, shown in
// the file's order (the bot ranks them; never re-sort).
import { loadLeaderboards } from "./data.js";
import { el, fill, icon, loadFailed, comingSoon } from "./ui.js";
import { formatUkMoment } from "./time.js";

const boards = document.getElementById("boards");

function winRate(won, lost) {
  return won + lost === 0 ? "–" : Math.round((won / (won + lost)) * 100) + "%";
}

function table(title, picture, columns, rows) {
  const body = rows.length
    ? el("div", "table-scroll", el("table", "data",
        el("thead", null, el("tr", null, ...columns.map(([label, cls]) => el("th", cls, label)))),
        el("tbody", null, ...rows.map((cells) =>
          el("tr", null, ...cells.map((c, i) => el("td", columns[i][1], i === 0 ? el("span", "rank-badge", c) : c)))))))
    : el("p", "muted", "No games played yet.");
  return el("section", null, el("h2", null, icon(picture), title), el("div", "card", body));
}

try {
  const res = await loadLeaderboards();
  if (res.status === "missing") {
    fill(boards, comingSoon("Trivia, Uno and chess top 10s will show up here soon."));
  } else if (res.status !== "ok") {
    fill(boards, loadFailed());
  } else {
    const { trivia, uno, chess, updatedAt } = res.data;
    fill(boards, el("div", "board-grid",
      table("Trivia", "brain", [["#", "rank"], ["User", "name"], ["Points", "num"]],
        trivia.map((r, i) => [String(i + 1), r.name, String(r.points)])),
      table("Uno", "layers", [["#", "rank"], ["User", "name"], ["Points", "num"], ["Won", "num"], ["Lost", "num"], ["Win rate", "num"]],
        uno.map((r, i) => [String(i + 1), r.name, String(r.points), String(r.won), String(r.lost), winRate(r.won, r.lost)])),
      table("Chess", "chess-knight", [["#", "rank"], ["User", "name"], ["Rating", "num"], ["Won", "num"], ["Drawn", "num"], ["Lost", "num"]],
        chess.map((r, i) => [String(i + 1), r.name, String(r.rating), String(r.won), String(r.drawn), String(r.lost)]))
    ));
    if (updatedAt) document.getElementById("boardsUpdated").textContent = "Updated " + formatUkMoment(updatedAt) + ".";
  }
} catch (err) {
  console.error(err);
  fill(boards, loadFailed());
}
