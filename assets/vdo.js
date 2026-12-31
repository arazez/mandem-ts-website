// VDO.Ninja, which carries the picture for screen sharing (screen.js and
// watch.js), in a frame. The bot never sees the picture.
// Owner's ruling: nobody may find out anyone else's IP address, so "relay" is
// in every address here and must stay. It makes each browser connect only to
// VDO.Ninja's relay; if that fails, nothing connects.
import { el } from "./ui.js";

const VDO = "https://vdo.ninja";
const COMMON = "relay&cleanoutput&nosettings";
// Kilobits a second for each viewer; VDO.Ninja's own choice is 2500. 4000 is the
// most it allows through its relay. Not "scale=100" (always full size): measured,
// it only spread the same data over more pixels, and very busy scenes stuttered.
const RATE = 4000;
// What the sharer can pick (owner's request); the bot tells people watching which.
// - Games: a fast spin changes the whole picture at once, and when too little
//   gets through the relay, frames are dropped. Measured in fast turns, in H264:
//   at 3000 kilobits 900p fell to 38 frames a second and 720p kept 59; at 2000,
//   20 (with freezes) and 33. H265 kept 59 at 720p even at 2000, so it's asked
//   for first; H264 is used if either computer can't. "motion" as the content
//   hint is worse: it shrinks the picture to a blur.
// - Videos: 1080p in the usual VP8, which the owner found smoother for YouTube.
const QUALITY = {
  games: { width: 1280, height: 720, codec: "&codec=h265,h264" },
  videos: { width: 1920, height: 1080, codec: "" },
};
const qualityOf = (name) => (Object.hasOwn(QUALITY, name) ? QUALITY[name] : QUALITY.games);

// Runs inside the sharer's frame (their "b64js" option, for pages that embed
// it), before anything is shared:
// - Sound: VDO.Ninja doesn't say which kind it wants for a window, and Chrome
//   then offers the whole computer's, TeamSpeak included. Ask for the window's
//   own, with its tick box already on, and drop the computer's if it comes
//   anyway (older Windows).
// - A boost, because a window's sound comes as loud as the game plays it: one
//   turned down in its own settings reaches everyone almost silent, however
//   loud the sharer's headphones are. A limiter keeps the boost from blasting
//   anyone. The page is told how loud it is ("mandem-sound"; null = no sound).
// - The size, which the page can change at any time ("mandemSize"): the picture
//   being shared takes it at once, and so does the next window picked.
// - A button to swap to another window or tab. It has to be in the frame:
//   browsers only open the picker for a click in the page that shares.
function sharerExtras() {
  const media = navigator.mediaDevices;
  const pick = media.getDisplayMedia.bind(media);
  const tell = (value) => window.parent.postMessage({ action: "mandem-sound", value }, "*");
  let boost = 1;
  let gain = null;
  let size = null;    // what the page last asked for, if it has
  let picture = null; // the video being shared
  // The same sound through the boost and the limiter, as a track to send.
  const boosted = (sound) => {
    const audio = new AudioContext();
    const source = audio.createMediaStreamSource(new MediaStream([sound]));
    const meter = audio.createAnalyser();
    meter.fftSize = 32768;
    gain = audio.createGain();
    gain.gain.value = boost;
    const limiter = new DynamicsCompressorNode(audio, { threshold: -6, knee: 0, ratio: 20, attack: 0.003, release: 0.1 });
    const out = audio.createMediaStreamDestination();
    source.connect(meter);
    source.connect(gain).connect(limiter).connect(out);
    const samples = new Float32Array(meter.fftSize);
    const timer = setInterval(() => {
      meter.getFloatTimeDomainData(samples);
      tell(samples.reduce((peak, s) => Math.max(peak, Math.abs(s)), 0));
    }, 500);
    const track = out.stream.getAudioTracks()[0];
    const stop = track.stop.bind(track);
    track.stop = () => {
      clearInterval(timer);
      sound.stop();
      stop();
      audio.close().catch(() => {});
    };
    sound.addEventListener("ended", () => {
      track.stop();
      tell(null);
      track.dispatchEvent(new Event("ended"));
    });
    return track;
  };
  media.getDisplayMedia = async (options) => {
    const video = size && options && typeof options.video === "object" ? { ...options.video, ...size } : options && options.video;
    const wanted = { ...options, video, systemAudio: "exclude", windowAudio: "window", surfaceSwitching: "include" };
    const stream = await pick({ ...wanted, audioSelection: "preferred" }).catch((error) => {
      if (error instanceof TypeError) return pick(wanted); // a browser with other words for it
      throw error;
    });
    picture = stream.getVideoTracks()[0];
    stream.getAudioTracks().forEach((t) => {
      stream.removeTrack(t);
      if (t.label === "System Audio") t.stop();
      else stream.addTrack(boosted(t));
    });
    if (!stream.getAudioTracks().length) tell(null);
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
    if (e.source !== window.parent || !e.data) return;
    if (typeof e.data.mandemBoost === "number") {
      boost = Math.min(100, Math.max(1, e.data.mandemBoost));
      if (gain) gain.gain.value = boost;
    }
    if (e.data.mandemSize) {
      const { width, height } = e.data.mandemSize;
      size = { width: { ideal: width }, height: { ideal: height } };
      // If the browser won't, the picture just stays the size it was.
      if (picture && picture.readyState === "live") picture.applyConstraints({ ...size, frameRate: { ideal: 60 } }).catch(() => {});
    }
    if (e.data.mandemSharing) {
      swap.style.display = typeof window.toggleScreenShare === "function" ? "" : "none";
    }
  });
}
const EXTRAS = encodeURIComponent(btoa(encodeURIComponent("(" + sharerExtras + ")()")));

// Their own notes about microphones and settings, which are turned off here.
// Their share box in this site's colours. The button stays green: the
// instructions here and in the bot's guide say "the green button".
const STYLE = "#gear_screen, .info-box { display: none !important; }" +
  "body, #container-2 { background: #1c1f26 !important; border-color: transparent !important; box-shadow: none !important; font-family: sans-serif !important; }" +
  // Only their picture and button, in the middle: 240px tall,
  // without the hidden parts below them. The page around it has the title.
  "#container-2 #add_screen { display: none !important; }" +
  "#container-2 .container-inner { position: absolute !important; top: max(0px, calc(50% - 120px)) !important; left: 0 !important; right: 0 !important; width: auto !important; height: 240px !important; min-height: 0 !important; overflow: hidden !important; margin: 0 !important; padding: 0 !important; background: none !important; box-shadow: none !important; border: 0 !important; }" +
  "#container-2 .container-inner > br { display: none !important; }" +
  ".mainScreenShareButton { background: #3ddc84 !important; color: #0e0f12 !important; border: 0 !important; border-radius: 10px !important; padding: 0.8rem 1.5rem !important; font: 600 1rem sans-serif !important; box-shadow: none !important; }" +
  ".mainScreenShareButton:hover { background: #63e59d !important; }" +
  ".mainScreenShareButton span { display: inline-block; text-transform: lowercase; } .mainScreenShareButton span::first-letter { text-transform: uppercase; }" +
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
    // Another address in the same frame, so a full screen stays one and Back isn't filled up.
    go(to) {
      if (frame.contentWindow) frame.contentWindow.location.replace(to);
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
export function shareFrame(stream, quality, onEvent) {
  if (!usable(stream)) throw new Error("That stream makes no sense");
  const { width, height } = qualityOf(quality);
  const vdo = vdoFrame(VDO + "/?push=" + stream.id + "&screenshare&audiodevice=0&systemaudio=exclude&maxviewers=10&outboundvideobitrate=" + RATE + "&width=" + width + "&height=" + height + "&" + COMMON + "&b64js=" + EXTRAS + "#p=" + stream.password,
    "display-capture; autoplay", "Pick what to share", onEvent);
  return {
    ...vdo,
    setQuality(name) {
      const to = qualityOf(name);
      vdo.send({ mandemSize: { width: to.width, height: to.height } });
    },
  };
}

export function watchFrame(stream, name, quality, onEvent) {
  if (!usable(stream)) throw new Error("That stream makes no sense");
  // The picture is sent at the size of the player. Without "dpr" that ignores
  // Windows display scaling (125%, 150%), and arrives too small and blurry.
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const address = (picked) => VDO + "/?view=" + stream.id + "&videobitrate=" + RATE + qualityOf(picked).codec + "&dpr=" + dpr + "&" + COMMON + "#p=" + stream.password;
  const vdo = vdoFrame(address(quality), "autoplay; fullscreen", name + "'s screen", onEvent);
  let leaving = null;
  return {
    ...vdo,
    // The viewer asks for the kind of video, so a change means connecting
    // again. Hanging up first: otherwise the old connection lingers, counted
    // as one more person and taking one of the 10 places.
    setQuality(picked) {
      vdo.send({ close: true });
      clearTimeout(leaving);
      leaving = setTimeout(() => vdo.go(address(picked)), 500);
    },
  };
}
