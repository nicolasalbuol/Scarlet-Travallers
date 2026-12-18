import React, { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, FileAudio2, Music2, Square, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MUSIC_TOPIC, MUSIC_TRACK, musicMessage, musicSource } from "./sources";
import FileMusic from "./FileMusic";
import ServicePlayer from "./ServicePlayer";

function RemoteMusic({ track, deafened }) {
  const audio = useRef(null);
  const [level, setLevel] = useState(35);
  const [muted, setMuted] = useState(false);
  const silent = deafened || muted;
  useEffect(() => {
    const node = audio.current;
    track.attach(node);
    return () => { track.detach(node); };
  }, [track]);
  useEffect(() => { track.setVolume(silent ? 0 : level / 100); }, [track, level, silent]);
  return (
    <div className="flex items-center gap-2">
      <audio ref={audio} autoPlay muted={silent} />
      <button type="button" aria-label={muted ? "Ouvir música" : "Silenciar música para mim"}
        className="rounded p-1 hover:bg-muted" disabled={deafened} onClick={() => setMuted(!muted)}>
        {silent ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
      </button>
      <input type="range" aria-label="Volume da música para mim" min="0" max="100" value={level}
        disabled={deafened} onChange={(e) => { setLevel(Number(e.target.value)); setMuted(false); }}
        className="flex-1 min-w-0 accent-primary" />
      <span className="tabular-nums">{silent ? 0 : level}%</span>
    </div>
  );
}

const empty = { source: null, playback: null };

// Os links e comandos só circulam na sala atual. A chamada não guarda histórico da trilha.
export default function MusicPanel({ room, events, deafened }) {
  const local = room.localParticipant;
  const master = local.metadata === "scarlet-master";
  const host = [...room.remoteParticipants.values()].find((p) => p.metadata === "scarlet-master");
  const remoteTrack = host?.getTrackPublication("screen_share_audio");
  const audio = remoteTrack?.trackName === MUSIC_TRACK ? remoteTrack.track : null;
  const [file, setFile] = useState(null);
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [{ source, playback }, setState] = useState(empty);
  const current = useRef(empty);

  const broadcast = useCallback(() => {
    const state = current.current;
    const packet = new TextEncoder().encode(JSON.stringify({ url: state.source?.url || null, playback: state.playback }));
    local.publishData(packet, { reliable: true, topic: MUSIC_TOPIC }).catch(() => {
      if (room.state === "connected") setError("Não foi possível compartilhar a música. Tente novamente.");
    });
  }, [room, local]);
  const onPlayback = useCallback(({ playing, position }) => {
    if (!master || current.current.source?.provider !== "youtube") return;
    current.current.playback = { playing, position, sentAt: Date.now() };
    broadcast();
  }, [master, broadcast]);

  useEffect(() => {
    if (!master) {
      const receive = (bytes, sender, _kind, topic) => {
        const message = musicMessage(bytes, sender, topic);
        if (message) setState(message);
      };
      const clear = (sender) => { if (sender.metadata === "scarlet-master") setState(empty); };
      room.on(events.DataReceived, receive);
      room.on(events.ParticipantDisconnected, clear);
      return () => {
        room.off(events.DataReceived, receive);
        room.off(events.ParticipantDisconnected, clear);
      };
    }
    // Repete o estado para quem entrar mais tarde ou voltar de uma reconexão.
    const sync = () => { if (current.current.source && room.state === "connected") broadcast(); };
    const interval = setInterval(sync, 6000);
    room.on(events.ParticipantConnected, sync);
    room.on(events.Reconnected, broadcast);
    return () => {
      clearInterval(interval);
      room.off(events.ParticipantConnected, sync);
      room.off(events.Reconnected, broadcast);
    };
  }, [master, room, events, broadcast]);

  const youtube = source?.provider === "youtube";

  const stopFile = useCallback(() => setFile(null), []);
  const fileError = useCallback((message) => { setFile(null); setOpen(true); setError(message); }, []);
  const share = (next) => {
    current.current = { source: next, playback: null };
    setState({ ...current.current });
    setError("");
    setLink("");
    setOpen(false);
    broadcast();
  };
  const active = !!(audio || file || source);
  if (!master && !active) return null;
  const jam = ["socialsession", "jam"].includes(source?.kind);
  return (
    <section aria-label="Música da sessão" className="space-y-2 border-t pt-2 text-xs">
      {!active ? (
        <>
          <button type="button" className="flex w-full items-center justify-center gap-2 py-1 text-accent hover:underline"
            aria-expanded={open} onClick={() => { setOpen(!open); setError(""); }}>
            <Music2 className="size-4" /> {open ? "Fechar música" : "Adicionar música"}
          </button>
          {open && (
            <div className="space-y-2">
              <label className="relative flex cursor-pointer items-center justify-center gap-2 rounded-md border p-2 hover:bg-muted focus-within:ring">
                <FileAudio2 className="size-4" /> Escolher arquivo de áudio
                <input type="file" className="sr-only" accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac,.opus" onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (!chosen) return;
                  setError("");
                  setOpen(false);
                  setFile(chosen);
                }} />
              </label>
              <form className="flex items-center gap-1" onSubmit={(e) => {
                e.preventDefault();
                const next = musicSource(link);
                if (!next) return setError("Use um link de vídeo do YouTube, de música do Spotify ou de convite do Jam.");
                share(next);
              }}>
                <input type="url" required aria-label="Link do YouTube ou Spotify" placeholder="YouTube ou Spotify"
                  className="flex-1 min-w-0 rounded-md border bg-background px-2 h-8" value={link} maxLength={1800}
                  onChange={(e) => setLink(e.target.value)} />
                <Button size="sm" type="submit">Compartilhar</Button>
              </form>
              <p className="text-muted-foreground">O arquivo toca na chamada. Para ouvir Spotify em grupo, cole um convite do Jam.</p>
            </div>
          )}
        </>
      ) : (
        <div className="flex items-center justify-between gap-1">
          <span className="flex items-center gap-1.5 font-medium text-primary">
            <Music2 className="size-4" /> {source ? youtube ? "YouTube" : jam ? "Spotify Jam" : "Spotify" : "Trilha da sessão"}
          </span>
          {master && source && <button type="button" className="flex gap-1 items-center p-1 hover:underline" onClick={() => share(null)}>
            <Square className="size-3" /> Encerrar música
          </button>}
        </div>
      )}
      {master && file && <FileMusic room={room} file={file} deafened={deafened} onStop={stopFile} onError={fileError} />}
      {!master && audio && <RemoteMusic track={audio} deafened={deafened} />}
      {youtube && <ServicePlayer key={source.id} source={source} playback={playback} master={master}
        deafened={deafened} onPlayback={onPlayback} />}
      {source && (
        <a className="flex items-center gap-1.5 text-accent hover:underline" href={source.url} target="_blank" rel="noopener noreferrer">
          <ExternalLink className="size-3.5" /> {youtube ? "Abrir no YouTube" : jam ? "Entrar no Jam do Spotify" : "Abrir no Spotify"}
        </a>
      )}
      {source?.provider === "spotify" && <p className="text-muted-foreground">
        {jam || source.kind === "link" ? "Para ouvir um Jam à distância, cada pessoa precisa de Premium." : "Cada pessoa controla a reprodução no Spotify."}
      </p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </section>
  );
}
