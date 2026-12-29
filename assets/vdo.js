// VDO.Ninja, which carries the picture for screen sharing (screen.js and
// watch.js), in a frame. The bot never sees the picture.
// Owner's ruling: nobody may find out anyone else's IP address, so "relay" is
// in every address here and must stay. It makes each browser connect only to
// VDO.Ninja's relay; if that fails, nothing connects.
import { el } from "./ui.js";

const VDO = "https://vdo.ninja";
const COMMON = "relay&cleanoutput&nosettings";

// Their own notes about microphones and settings, which are turned off here.
const STYLE = "#gear_screen, .info-box { display: none !important; }";

function vdoFrame(address, allow, title, onEvent) {
  const frame = el("iframe", "vdo-frame");
  frame.allow = allow;
  frame.title = title;
  frame.referrerPolicy = "no-referrer";
  frame.src = address;
  const listen = (e) => {
    if (e.origin !== VDO || e.source !== frame.contentWindow || !e.data || typeof e.data.action !== "string") return;
    onEvent(e.data.action, e.data.value, e.data.UUID);
  };
  window.addEventListener("message", listen);
  frame.addEventListener("load", () => frame.contentWindow && frame.contentWindow.postMessage({ style: STYLE }, VDO));
  return {
    frame,
    // Taking the frame off the page ends its connections, and the capture.
    close() {
      window.removeEventListener("message", listen);
      frame.remove();
    },
  };
}

const usable = (stream) => Boolean(stream) && /^[a-z0-9]{8,64}$/.test(stream.id) && /^[a-z0-9]{8,64}$/.test(stream.password);

// The sharer's end. No microphone or camera: TeamSpeak carries the voices. No
// whole-computer sound either, or everyone would hear themselves back from
// TeamSpeak; a browser tab's own sound still goes.
export function shareFrame(stream, onEvent) {
  if (!usable(stream)) throw new Error("That stream makes no sense");
  return vdoFrame(VDO + "/?push=" + stream.id + "&screenshare&audiodevice=0&systemaudio=exclude&maxviewers=10&" + COMMON + "#p=" + stream.password,
    "display-capture; autoplay", "Pick what to share", onEvent);
}

export function watchFrame(stream, name, onEvent) {
  if (!usable(stream)) throw new Error("That stream makes no sense");
  return vdoFrame(VDO + "/?view=" + stream.id + "&" + COMMON + "#p=" + stream.password, "autoplay; fullscreen", name + "'s screen", onEvent);
}
