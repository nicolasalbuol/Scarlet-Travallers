import { describe, it, expect } from "vitest";
import { MUSIC_TOPIC, musicMessage, musicSource } from "./sources";

describe("fontes da trilha da mesa", () => {
  it.each([
    "https://www.youtube.com/watch?v=dQ9aaAaA-01&autoplay=1",
    "https://youtu.be/dQ9aaAaA-01?si=user",
    "https://music.youtube.com/watch?v=dQ9aaAaA-01",
    "https://youtube.com/shorts/dQ9aaAaA-01",
  ])("usa só o identificador de vídeo de %s", (link) => {
    expect(musicSource(link).url).toBe("https://www.youtube.com/watch?v=dQ9aaAaA-01");
  });
  it("preserva o convite do Jam e aceita os links de música do Spotify", () => {
    const invite = "https://open.spotify.com/socialsession/0123aBCdefgh?si=abc-01";
    expect(musicSource(invite).url).toBe(invite);
    expect(musicSource("https://spotify.link/ABCDef12").kind).toBe("link");
    expect(musicSource("https://open.spotify.com/intl-pt/track/0123456789?si=a").url)
      .toBe("https://open.spotify.com/track/0123456789");
  });
  it.each(["javascript:alert(1)", "https://spotify.link.example/abc123", "https://youtube.com@foreign.test/",
    "https://youtube.com/watch?v=abc", "http://example.org/file.mp3", null, "https://open.spotify.com/redirect/123456789"])
  ("rejeita destino inválido %s", (link) => expect(musicSource(link)).toBeNull());
  it("valida remetente, tópico, posição e encerramento da música na chamada", () => {
    const master = { metadata: "scarlet-master" };
    const encode = (data) => new TextEncoder().encode(JSON.stringify(data));
    const playback = { position: 26.4, playing: true, sentAt: Date.now() };
    const msg = encode({ url: "https://youtu.be/dQ9aaAaA-01", playback });
    expect(musicMessage(msg, master, MUSIC_TOPIC).playback).toEqual(playback);
    expect(musicMessage(msg, { metadata: "scarlet-player" }, MUSIC_TOPIC)).toBeNull();
    expect(musicMessage(msg, master, "outro")).toBeNull();
    expect(musicMessage(encode({ url: null }), master, MUSIC_TOPIC).source).toBeNull();
    expect(musicMessage(encode({ url: "https://youtu.be/dQ9aaAaA-01", playback: { ...playback, position: -1 } }), master, MUSIC_TOPIC).playback).toBeNull();
  });
});
