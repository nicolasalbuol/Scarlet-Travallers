const YOUTUBE = "https://www.youtube.com";
const validTime = (value) => Number.isFinite(value) && value >= 0;

export function embedUrl(id, position) {
  const url = new URL(`/embed/${id}`, YOUTUBE);
  url.searchParams.set("enablejsapi", "1");
  url.searchParams.set("origin", window.location.origin);
  url.searchParams.set("playsinline", "1");
  if (position >= 1) url.searchParams.set("start", Math.floor(position));
  return url.href;
}

// O player permanece externo. Só circulam eventos de reprodução, nunca dados da sessão.
export function connectYoutube(frame, master, { onState, onPlayback }) {
  let ready = false;
  let following = false;
  let remote = null;
  let playing = false;
  let position = 0;
  let sampledAt = 0;
  let lastSeek = 0;
  let pendingPlay;

  const post = (data) => frame.contentWindow?.postMessage(
    JSON.stringify({ ...data, id: 1, channel: "widget" }), YOUTUBE,
  );
  const command = (func, ...args) => post({ event: "command", func, args });
  const update = (status = "ready") => onState({ status, playing, following });
  const publish = () => onPlayback({ playing, position });
  const listen = () => post({ event: "listening" });
  const retry = setInterval(listen, 500);
  const timeout = setTimeout(() => {
    clearInterval(retry);
    if (!ready) update("manual");
  }, 10000);
  const heartbeat = master && setInterval(() => {
    if (ready && sampledAt) publish();
  }, 10000);

  function blocked() {
    clearTimeout(pendingPlay);
    following = false;
    update("blocked");
  }

  function play() {
    command("playVideo");
    clearTimeout(pendingPlay);
    pendingPlay = setTimeout(() => { if (!playing) blocked(); }, 8000);
  }

  function sync() {
    if (!ready || !following || !remote) return;
    if (!remote.playing) {
      clearTimeout(pendingPlay);
      command("pauseVideo");
      return;
    }
    const now = Date.now();
    const age = (now - remote.sentAt) / 1000;
    const target = remote.position + (age > 0 && age < 30 ? age : 0);
    if (Math.abs(target - position) > 2 && now - lastSeek > 3000) {
      lastSeek = now;
      command("seekTo", target, true);
    }
    if (!playing) play();
  }

  function sample(state, time) {
    const now = Date.now();
    const previous = playing;
    if (state === 1) playing = true;
    if (state === 0 || state === 2) playing = false;
    const expected = position + (previous ? (now - sampledAt) / 1000 : 0);
    const seek = sampledAt && validTime(time) && Math.abs(time - expected) > 1.25;
    if (validTime(time)) position = time;
    sampledAt = now;
    if (playing) clearTimeout(pendingPlay);
    if (playing !== previous) {
      // Uma pausa manual local não deve ser desfeita pelo próximo aviso do mestre.
      if (!playing && remote?.playing) following = false;
      update();
    }
    if (master && (playing !== previous || seek)) publish();
  }

  function receive(event) {
    if (event.origin !== YOUTUBE || event.source !== frame.contentWindow) return;
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (!message) return;
    const { event: type, info } = message;
    if (!ready && (type === "initialDelivery" || type === "onReady")) {
      ready = true;
      clearInterval(retry);
      clearTimeout(timeout);
      for (const name of ["onStateChange", "onAutoplayBlocked", "onError"]) command("addEventListener", name);
      update();
    }
    if (type === "onError") {
      clearTimeout(pendingPlay);
      clearTimeout(timeout);
      clearInterval(retry);
      sample(2);
      ready = false;
      update("error");
    } else if (type === "onAutoplayBlocked") blocked();
    else if (type === "onStateChange") sample(info);
    else if ((type === "initialDelivery" || type === "infoDelivery") && info) {
      if (validTime(info.currentTime) || Number.isInteger(info.playerState)) sample(info.playerState, info.currentTime);
    }
  }

  window.addEventListener("message", receive);
  frame.addEventListener("load", listen);
  return {
    receivePlayback(next) {
      if (master || !next || typeof next.playing !== "boolean" || !validTime(next.position) ||
          !validTime(next.sentAt) || next.sentAt < remote?.sentAt) return;
      remote = next;
      sync();
    },
    toggle() {
      if (!ready) return;
      if (master) {
        if (playing) command("pauseVideo");
        else play();
      } else {
        following = !following;
        if (following) sync();
        else {
          clearTimeout(pendingPlay);
          command("pauseVideo");
        }
      }
      update();
    },
    destroy() {
      clearInterval(retry);
      clearInterval(heartbeat);
      clearTimeout(timeout);
      clearTimeout(pendingPlay);
      frame.removeEventListener("load", listen);
      window.removeEventListener("message", receive);
      return { playing, position };
    },
  };
}
