// Home page: a "donations are open" box while the window is open, so people
// following old donate links find their way to Supporters.
import { loadDonations } from "./data.js";
import { el, fill, icon } from "./ui.js";
import { donationStatus, lastOpenDay } from "./donation-state.js";
import { formatDateOnly } from "./time.js";

try {
  const res = await loadDonations();
  if (res.status === "ok") {
    const { state, win } = donationStatus(res.data);
    const box = document.getElementById("donationCallout");
    const callout = el("a", "callout");
    callout.href = "supporters";
    if (state === "open") {
      fill(callout, el("span", null, el("strong", null, "Donations are open until " + formatDateOnly(lastOpenDay(win)) + "."),
        " Help keep the server online for another year, and get perks for it."), el("span", "callout-go", "Go to Supporters", icon("arrow-right")));
    } else if (state === "goal") {
      fill(callout, el("span", null, el("strong", null, "We hit this year's goal."), " Thank you!"), el("span", "callout-go", "See everyone who chipped in", icon("arrow-right")));
    }
    if (state !== "closed") {
      fill(box, callout);
      box.hidden = false;
    }
  }
} catch (err) {
  console.error(err); // the box is optional; the page works without it
}
