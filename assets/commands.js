// Commands and Admin pages: the search box, and the phone "Top" button. Builds the side index ("On this page") from the section
// headings and commands, so it never needs editing by hand, highlights the
// section you're reading, and glows the command you clicked. Everything read here is fixed page text.
import { el } from "./ui.js";

const toc = document.getElementById("toc");
const sections = [...document.querySelectorAll("#commands .cmd-group")];
const slug = (text) => text.toLowerCase().replace(/<[^>]*>/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// "!perks <name>": show the parts to fill in differently from the parts to
// type as they are. The text itself stays the same, so copying still works.
document.querySelectorAll("#commands dt code").forEach((code) => {
  const parts = code.textContent.split(/(<[^>]*>|\[[^\]]*\])/).filter(Boolean);
  code.replaceChildren(...parts.map((part) => (/^[<[]/.test(part) ? el("span", "cmd-arg", part) : part)));
});

const list = el("ul", "toc-list");
const links = new Map();
sections.forEach((section) => {
  const heading = section.querySelector("h2");
  section.id = slug(heading.textContent);
  const a = el("a", null, heading.textContent);
  a.href = "#" + section.id;
  a.addEventListener("click", (e) => { if (staysHere(e)) jumpNear(section); });
  links.set(section, a);

  const sub = el("ul", "toc-sub");
  const seen = new Set();
  section.querySelectorAll("dt").forEach((dt) => {
    const first = dt.querySelector("code");
    if (!first) return;
    // "!perks <name>" → id "cmd-perks-name". The link shows the command
    // without its arguments, listed once ("!perks" covers "!perks <name>").
    dt.id = "cmd-" + slug(first.textContent);
    const label = first.textContent.replace(/\s*[<[].*$/, "");
    if (seen.has(label)) return;
    seen.add(label);
    const link = el("a", null, label);
    link.href = "#" + dt.id;
    link.addEventListener("click", (e) => {
      if (!staysHere(e)) return;
      centre(dt);
      jumpNear(dt);
      flash(dt);
    });
    sub.append(el("li", null, link));
  });
  list.append(el("li", null, a, sub));
});

// --- Which commands show ---
// Each filter says yes or no to a command (its <dt> and the <dd> after it),
// and only commands every filter agrees to show. The search box is one; the
// Admin page's rank switch (assets/admin.js) is another.
const plain = (text) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ");
const commands = sections.flatMap((section) => [...section.querySelectorAll("dt")].map((dt) => {
  const dd = dt.nextElementSibling;
  const about = dd.cloneNode(true);
  about.querySelector(".who")?.remove(); // or "owner" would find nearly everything on Admin
  return { dt, dd, section, text: plain([section.querySelector("h2"), dt, about].map((n) => n.textContent).join(" ")) };
}));
const filters = new Map();

export function setFilter(name, fits) {
  filters.set(name, fits);
  showMatches();
  if (search.value) countFound();
}

function showMatches() {
  const tests = [...filters.values()];
  commands.forEach((c) => { c.dt.hidden = c.dd.hidden = !tests.every((test) => test(c)); });
  sections.forEach((section) => {
    const shown = commands.filter((c) => c.section === section && !c.dt.hidden);
    section.hidden = shown.length === 0;
    // No divider line above the first command left showing, or gap below the last.
    commands.filter((c) => c.section === section).forEach((c) => {
      c.dt.classList.toggle("first-shown", c === shown[0]);
      c.dd.classList.toggle("last-shown", c === shown.at(-1));
    });
  });
  list.querySelectorAll("a").forEach((a) => {
    const target = document.getElementById(a.getAttribute("href").slice(1));
    // A link can stand for several commands ("!perks" and "!perks <name>").
    const label = a.textContent;
    a.parentElement.hidden = target.matches("section") ? target.hidden
      : !commands.some((c) => !c.dt.hidden && c.section === target.closest("section") &&
          c.dt.querySelector("code")?.textContent.replace(/\s*[<[].*$/, "") === label);
  });
}

const search = el("input", "cmd-search");
search.type = "search";
search.placeholder = "Search commands";
search.setAttribute("aria-label", "Search commands");
search.autocomplete = "off";
search.spellcheck = false;
const found = el("p", "cmd-found");
found.setAttribute("role", "status");
const none = el("div", "notice", el("strong", null, "No commands found"), "Try a shorter or different word.");
none.hidden = true;
const area = document.getElementById("commands");
area.prepend(none);

function countFound() {
  const searching = search.value.trim() !== "";
  const count = commands.filter((c) => !c.dt.hidden).length;
  found.textContent = searching ? count + (count === 1 ? " command" : " commands") + " found" : "";
  none.hidden = !searching || count > 0;
}

function runSearch() {
  const words = plain(search.value).split(" ").filter(Boolean);
  setFilter("search", (c) => words.every((w) => c.text.includes(w)));
  countFound();
  // Keeps the page from shrinking, which would move the box being typed in.
  area.classList.toggle("searching", words.length > 0);
}
search.addEventListener("input", () => {
  runSearch();
  // Typed from further down the page: show the results from the top.
  const above = area.getBoundingClientRect().top - document.getElementById("site-nav").offsetHeight - 24;
  if (above < 0) window.scrollBy({ top: above, behavior: "instant" });
});
toc.append(el("div", "cmd-search-box", search, found));

const box = el("details", "toc-box", el("summary", null, "On this page"), list);
// Open on wide screens, where it sits at the side; collapsed on phones.
box.open = window.matchMedia("(min-width: 860px)").matches;
toc.append(box);

// Has the link stop with the command in the middle of the screen, below the
// navbar. One too tall for that starts just under the navbar instead.
function centre(dt) {
  const nav = document.getElementById("site-nav").offsetHeight;
  const height = dt.nextElementSibling.getBoundingClientRect().bottom - dt.getBoundingClientRect().top;
  dt.style.scrollMarginTop = Math.max(nav + 16, (window.innerHeight + nav - height) / 2) + "px";
}

// Phones: back to the search box and index (hidden on wide screens, where
// they stay in view).
const toTop = el("button", "to-top", "Back to top");
toTop.type = "button";
toTop.setAttribute("aria-label", "Back to top");
toTop.addEventListener("click", () => {
  if (window.scrollY > GLIDE) window.scrollTo({ top: GLIDE, behavior: "instant" });
  window.scrollTo({ top: 0 });
});
document.body.append(toTop);
const showToTop = () => toTop.classList.toggle("show", window.scrollY > window.innerHeight);
window.addEventListener("scroll", showToTop, { passive: true });
showToTop();

// Long smooth scrolls feel slow, so jump to just short of the target first;
// the link itself then glides the last bit.
const GLIDE = 200;
function jumpNear(target) {
  const distance = target.getBoundingClientRect().top - parseFloat(getComputedStyle(target).scrollMarginTop);
  if (Math.abs(distance) <= GLIDE) return;
  window.scrollBy({ top: distance - Math.sign(distance) * GLIDE, behavior: "instant" });
}

// Ctrl, Cmd and Shift clicks open a new tab or window, so nothing moves here.
const staysHere = (e) => !e.ctrlKey && !e.metaKey && !e.shiftKey;

// One soft outline around the command and its description (styles: .cmd-flash).
function flash(dt) {
  document.querySelectorAll(".cmd-flash").forEach((old) => old.remove());
  const card = dt.closest(".card");
  const from = card.getBoundingClientRect();
  const top = dt.querySelector("code").getBoundingClientRect().top - from.top - card.clientTop - 10;
  const dd = dt.nextElementSibling;
  const bottom = dd.getBoundingClientRect().bottom - parseFloat(getComputedStyle(dd).paddingBottom) - from.top - card.clientTop + 10;
  const glow = el("div", "cmd-flash");
  glow.setAttribute("aria-hidden", "true");
  glow.style.top = top + "px";
  glow.style.height = bottom - top + "px";
  glow.addEventListener("animationend", () => glow.remove());
  card.append(glow);
}

// A search kept by the browser after going back or reloading.
if (search.value) runSearch();

// Highlight the section at the top of the screen.
const observer = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (!entry.isIntersecting) return;
    links.forEach((a) => a.removeAttribute("aria-current"));
    links.get(entry.target).setAttribute("aria-current", "true");
  });
}, { rootMargin: "-80px 0px -70% 0px" });
sections.forEach((s) => observer.observe(s));
