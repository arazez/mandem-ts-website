// Builds the navbar and footer on every page, so they live in one place.
// A page marks itself with <body data-page="home"> and holds empty
// <nav id="site-nav"> and <footer id="site-footer"> elements.
// To add a page: add it to PAGES below. Links start with / so they also work
// from the 404 page, which GitHub shows at any depth (/a/b/c).

import { el, icon, link } from "./ui.js";
import "./copy.js";
import "./konami.js";
import { showLiveAlert } from "./live-alert.js";
import { startHideAndSeek } from "./john.js";

const PAGES = [
  { id: "home", href: "/", label: "Home" },
  { id: "commands", href: "/commands", label: "Commands" },
  { id: "supporters", href: "/supporters", label: "Supporters" },
  { id: "perks", href: "/perks", label: "Perks" },
  { id: "live", href: "/live", label: "Live now" },
  { id: "leaderboards", href: "/leaderboards", label: "Leaderboards" },
  { id: "rules", href: "/rules", label: "Rules" },
  { id: "faq", href: "/faq", label: "FAQ" }
];

const current = document.body.dataset.page;

const nav = document.getElementById("site-nav");
if (nav) {
  nav.className = "site-nav";
  nav.setAttribute("aria-label", "Main");
  const brand = link("/", "nav-brand", logo(), el("strong", null, "Mandem ", el("span", null, "Server")));
  const list = el("ul", "nav-links");
  PAGES.forEach((p) => {
    const a = link(p.href, null, p.label);
    if (p.id === current) a.setAttribute("aria-current", "page");
    list.append(el("li", null, a));
  });
  list.id = "nav-links";
  nav.replaceChildren(el("div", "wrap", brand, list, themeToggle(), menuButton(nav)));
  showLiveAlert(nav, current);
}

function logo() {
  const img = el("img");
  img.src = "/assets/lemon.svg";
  img.alt = "";
  return img;
}

// Phones: the links fold into a menu behind a burger button (see site.css).
function menuButton(nav) {
  const button = el("button", "nav-menu-btn");
  button.type = "button";
  button.setAttribute("aria-controls", "nav-links");
  const set = (open) => {
    nav.classList.toggle("open", open);
    button.setAttribute("aria-expanded", String(open));
    button.setAttribute("aria-label", open ? "Close menu" : "Menu");
    button.replaceChildren(icon(open ? "x" : "menu"));
  };
  set(false);
  button.addEventListener("click", (e) => {
    e.stopPropagation();
    set(!nav.classList.contains("open"));
  });
  document.addEventListener("click", (e) => { if (!nav.contains(e.target)) set(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") set(false); });
  return button;
}

// Light/dark switch. The choice is saved in this browser (assets/theme.js
// applies it on the next page before it draws).
function themeToggle() {
  const root = document.documentElement;
  const current = () => (root.getAttribute("data-theme") === "light" ? "light" : "dark");
  const button = el("button", "theme-toggle");
  button.type = "button";
  const label = () => {
    const next = current() === "light" ? "dark" : "light";
    button.replaceChildren(icon(next === "light" ? "sun" : "moon"));
    button.title = next === "light" ? "Light mode" : "Dark mode";
    button.setAttribute("aria-label", "Switch to " + next + " mode");
  };
  button.addEventListener("click", () => {
    const next = current() === "light" ? "dark" : "light";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("theme", next); } catch (err) { /* not remembered, that's fine */ }
    label();
  });
  label();
  return button;
}

const footer = document.getElementById("site-footer");
if (footer) {
  footer.className = "site-footer";
  footer.replaceChildren(
    el("div", "wrap",
      el("p", null, el("strong", null, "Questions? Reach out"), "Mandem Server, ts.arazez.com"),
      el("div", "contact-links",
        link("https://discord.com/users/162653503636897794", "contact-link", icon("discord", "brand-discord"), el("span", "visually-hidden", "Discord: "), "arazez"),
        link("https://twitter.com/arazez", "contact-link", icon("twitter", "brand-twitter"), el("span", "visually-hidden", "Twitter: "), "@arazez"),
        link("https://steamcommunity.com/profiles/76561198033745228/", "contact-link", icon("steam"), "Steam")
      )
    )
  );
}

startHideAndSeek(); // last: he hides behind the navbar and footer
