// One shared picture (!pic): mandem.arazez.com/picture#<id>. The id after #
// never reaches GitHub; the bot, which keeps the picture for a day, gives it
// to anyone who has the id. The name is inserted as text, never HTML.
// Local testing: ?api=http://localhost:39365/gunsmoke-bot/pics (see pic.js).
import { el, fill, notice, queryParam } from "./ui.js";
import { formatUkMoment } from "./time.js";

const PICS = queryParam("api") || "https://breakfastchief.baron.usbx.me/gunsmoke-bot/pics";
const root = document.getElementById("picture");
const title = document.getElementById("pictureTitle");
const lead = document.getElementById("pictureLead");

function gone() {
  title.textContent = "Picture";
  lead.textContent = "Shared on the server.";
  fill(root, notice("This picture is gone", "Pictures are deleted a day after they're shared, or sooner if someone takes them down."));
}

async function load() {
  const id = window.location.hash.slice(1);
  if (!/^[A-Za-z0-9_-]{24}$/.test(id)) return gone();
  try {
    const res = await fetch(PICS + "/api/picture", { cache: "no-store", headers: { Authorization: "Bearer " + id } });
    if (res.status === 404) return gone();
    if (!res.ok) throw new Error("The bot answered " + res.status);
    const about = await res.json();
    title.textContent = "Picture " + about.number;
    const when = formatUkMoment(new Date(about.sharedAt)); // "14.00", "yesterday, 23.10" or "Sat 3 Oct, 14.00"
    lead.textContent = "Shared by " + about.nickname + (/^\d/.test(when) ? " at " : ", ") + when + ". Click it for full size.";
    const image = el("img", "picture-full");
    image.alt = "Picture shared by " + about.nickname;
    image.src = PICS + "/file/" + id;
    image.addEventListener("error", () => fill(root, notice("The picture didn't load", "Refresh the page to try again.")));
    image.addEventListener("click", () => image.classList.toggle("actual"));
    fill(root, el("div", "picture-frame", image));
  } catch {
    fill(root, notice("Can't reach the bot right now", "Refresh the page in a minute."));
  }
}
window.addEventListener("hashchange", load);
load();
