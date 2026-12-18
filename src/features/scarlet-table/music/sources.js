// Os endereços vêm de outros participantes. Gere o destino a partir de IDs validados.
export function musicSource(input) {
  if (typeof input !== "string" || input.length > 1800) return null;
  let url;
  try { url = new URL(input.trim()); } catch { return null; }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
  const host = url.hostname;
  const parts = url.pathname.split("/").filter(Boolean);
  if (["youtube.com", "www.youtube.com", "music.youtube.com", "m.youtube.com", "youtu.be"].includes(host)) {
    const id = host === "youtu.be" ? parts[0] : parts[0] === "watch" ? url.searchParams.get("v")
      : ["embed", "shorts", "live"].includes(parts[0]) ? parts[1] : null;
    if (id && /^[\w-]{11}$/.test(id)) {
      return { provider: "youtube", kind: "video", id, url: "https://www.youtube.com/watch?v=" + id };
    }
  }
  if (host === "spotify.link" && parts.length === 1 && /^[\w-]{4,100}$/.test(parts[0])) {
    return { provider: "spotify", kind: "link", id: parts[0], url: "https://spotify.link/" + parts[0] };
  }
  if (host === "open.spotify.com") {
    if (/^intl-[a-z]{2}$/.test(parts[0])) parts.shift();
    const [kind, id] = parts;
    if (parts.length !== 2 || !["track", "album", "playlist", "episode", "socialsession", "jam"].includes(kind)
      || !/^[a-zA-Z0-9_-]{8,100}$/.test(id)) return null;
    const clean = new URL("https://open.spotify.com/" + kind + "/" + id);
    if (["socialsession", "jam"].includes(kind)) {
      for (const key of ["si", "sci"]) {
        const val = url.searchParams.get(key);
        if (val && /^[a-zA-Z0-9_:-]{1,150}$/.test(val)) clean.searchParams.set(key, val);
      }
    }
    return { provider: "spotify", kind, id, url: clean.href };
  }
  return null;
}

export const MUSIC_TOPIC = "scarlet.music.v1";
export const MUSIC_TRACK = "scarlet-music";

export function musicMessage(bytes, sender, topic) {
  if (topic !== MUSIC_TOPIC || sender?.metadata !== "scarlet-master" || bytes.length > 2500) return null;
  let data;
  try { data = JSON.parse(new TextDecoder().decode(bytes)); } catch { return null; }
  if (data?.url === null) return { source: null, playback: null };
  const source = musicSource(data?.url);
  if (!source) return null;
  const p = data.playback;
  const valid = typeof p?.playing === "boolean" && Number.isFinite(p.position) &&
    p.position >= 0 && p.position < 604800 && Number.isFinite(p.sentAt);
  return { source, playback: valid ? { playing: p.playing, position: p.position, sentAt: p.sentAt } : null };
}
