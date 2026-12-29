// VDO.Ninja, which carries the picture for screen sharing (screen.js and
// watch.js), in a frame. The bot never sees the picture.
// Owner's ruling: nobody may find out anyone else's IP address, so "relay" is
// in every address here and must stay. It makes each browser connect only to
// VDO.Ninja's relay; if that fails, nothing connects.
import { el } from "./ui.js";

const VDO = "https://vdo.ninja";
const COMMON = "relay&cleanoutput&nosettings";

// Runs inside the sharer's frame (their "b64js" option, for pages that embed
// it), before anything is shared:
// - Sound: VDO.Ninja doesn't say which kind it wants for a window, and Chrome
//   then offers the whole computer's, TeamSpeak included. Ask for the window's
//   own, and drop the computer's if it comes anyway (older Windows).
// - A button to swap to another window or tab. It has to be in the frame:
//   browsers only open the picker for a click in the page that shares.
function sharerExtras() {
  const media = navigator.mediaDevices;
  const pick = media.getDisplayMedia.bind(media);
  media.getDisplayMedia = async (options) => {
    const stream = await pick({ ...options, systemAudio: "exclude", windowAudio: "window", surfaceSwitching: "include" });
    stream.getAudioTracks().filter((t) => t.label === "System Audio").forEach((t) => {
      t.stop();
      stream.removeTrack(t);
    });
    return stream;
  };
  const swap = document.createElement("button");
  swap.type = "button";
  swap.id = "mandemSwap";
  swap.textContent = "Switch window or tab";
  swap.style.display = "none"; // until something is shared
  swap.addEventListener("click", async () => {
    swap.disabled = true;
    try {
      await window.toggleScreenShare(true);
    } finally {
      swap.disabled = false;
    }
  });
  document.body.append(swap);
  window.addEventListener("message", (e) => {
    if (e.source === window.parent && e.data && e.data.mandemSharing) {
      swap.style.display = typeof window.toggleScreenShare === "function" ? "" : "none";
    }
  });
}
const EXTRAS = encodeURIComponent(btoa(encodeURIComponent("(" + sharerExtras + ")()")));

// Their own notes about microphones and settings, which are turned off here.
const STYLE = "#gear_screen, .info-box { display: none !important; }" +
  "#mandemSwap { position: fixed; z-index: 1000; bottom: 1rem; left: 50%; transform: translateX(-50%); padding: 0.6rem 1.3rem; border: 0; border-radius: 10px; background: #ff7a1a; color: #0e0f12; font: 600 1rem sans-serif; cursor: pointer; }" +
  "#mandemSwap:hover { background: #ff8f3d; } #mandemSwap:disabled { opacity: 0.6; }";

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
    send(message) {
      if (frame.contentWindow) frame.contentWindow.postMessage(message, VDO);
    },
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
// TeamSpeak; a tab's or a window's own sound still goes.
export function shareFrame(stream, onEvent) {
  if (!usable(stream)) throw new Error("That stream makes no sense");
  return vdoFrame(VDO + "/?push=" + stream.id + "&screenshare&audiodevice=0&systemaudio=exclude&maxviewers=10&" + COMMON + "&b64js=" + EXTRAS + "#p=" + stream.password,
    "display-capture; autoplay", "Pick what to share", onEvent);
}

export function watchFrame(stream, name, onEvent) {
  if (!usable(stream)) throw new Error("That stream makes no sense");
  return vdoFrame(VDO + "/?view=" + stream.id + "&" + COMMON + "#p=" + stream.password, "autoplay; fullscreen", name + "'s screen", onEvent);
}
