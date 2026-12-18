import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pause, Play, Repeat, Square, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";

function clock(seconds) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

export default function FileMusic({ room, deafened, onStop, onError, file }) {
  const player = useRef(null);
  const settings = useRef(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [repeat, setRepeat] = useState(false);
  const [volume, setVolume] = useState(50);
  const [muted, setMuted] = useState(false);

  // Mudanças nos controles locais e nos callbacks não reiniciam a transmissão.
  useLayoutEffect(() => {
    settings.current = { onStop, onError, repeat, gain: deafened || muted ? 0 : volume / 100 };
    player.current?.update();
  }, [onStop, onError, repeat, volume, muted, deafened]);

  useEffect(() => {
    const local = room.localParticipant;
    const audio = new Audio();
    let closed = false;
    let published = false;
    let url, context, source, monitor, output, track;

    const unpublish = async () => {
      try {
        await local.unpublishTrack(track);
      } catch {
        // A sala pode ter sido desconectada durante a publicação.
      }
    };
    const dispose = () => {
      if (closed) return;
      closed = true;
      player.current = null;
      room.off("localTrackUnpublished", onUnpublished);
      audio.onended = audio.onerror = audio.onplaying = audio.onpause = null;
      audio.ontimeupdate = audio.ondurationchange = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      if (url) URL.revokeObjectURL(url);
      if (published) void unpublish();
      track?.stop();
      source?.disconnect();
      monitor?.disconnect();
      output?.disconnect();
      if (context) {
        context.onstatechange = null;
        void context.close().catch(() => {});
      }
    };
    const stop = () => {
      dispose();
      settings.current.onStop();
    };
    const fail = (message) => {
      if (closed) return;
      dispose();
      settings.current.onError(message);
    };
    function onUnpublished(publication) {
      // Durante uma reconexão o LiveKit pode republicar a mesma faixa ainda ativa.
      if (publication.track?.mediaStreamTrack === track && track.readyState === "ended") {
        published = false;
        fail("A transmissão de música foi interrompida. Selecione o arquivo novamente.");
      }
    }
    const update = () => {
      monitor.gain.value = settings.current.gain;
      audio.loop = settings.current.repeat;
    };
    const syncPlaying = () => setPlaying(!audio.paused && context.state === "running");
    const play = async () => {
      try {
        // As duas chamadas precisam ocorrer dentro do gesto do usuário no celular.
        await Promise.all([context.resume(), audio.play()]);
        if (!closed) syncPlaying();
      } catch (error) {
        if (closed || error.name === "AbortError") return;
        if (error.name === "NotAllowedError") {
          audio.pause();
          setPlaying(false);
          return;
        }
        fail("Não foi possível reproduzir o arquivo. Tente outro formato de áudio.");
      }
    };

    const start = async () => {
      // Evita publicar a primeira montagem descartada pelo StrictMode.
      await Promise.resolve();
      if (closed) return;
      context = new AudioContext();
      source = context.createMediaElementSource(audio);
      output = context.createMediaStreamDestination();
      monitor = context.createGain();
      update();
      // O volume e o silêncio só afetam o retorno do mestre.
      source.connect(output);
      source.connect(monitor);
      monitor.connect(context.destination);
      [track] = output.stream.getAudioTracks();
      context.onstatechange = syncPlaying;
      audio.onplaying = audio.onpause = syncPlaying;
      audio.ontimeupdate = () => setPosition(audio.currentTime);
      audio.ondurationchange = () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
      audio.onended = stop;
      audio.onerror = () => fail("Não foi possível ler o arquivo. Selecione um áudio compatível.");
      url = URL.createObjectURL(file);
      audio.src = url;
      room.on("localTrackUnpublished", onUnpublished);
      await local.publishTrack(track, {
        source: "screen_share_audio", name: "scarlet-music",
        forceStereo: true, dtx: false, red: false, audioPreset: { maxBitrate: 128_000 },
      });
      published = true;
      if (closed) return unpublish();
      setReady(true);
      void play();
    };

    setReady(false);
    setPlaying(false);
    setPosition(0);
    setDuration(0);
    player.current = { audio, play, stop, update: () => { if (monitor) update(); } };
    void start().catch(() => fail("Não foi possível transmitir a música. Confira a chamada e tente novamente."));
    return dispose;
  }, [file, room]);

  const toggleSound = muted ? "Ouvir música novamente" : "Silenciar música para mim";
  return (
    <div role="group" aria-label="Música do arquivo" className="min-w-0 space-y-2 text-xs">
      <p className="truncate font-medium" title={file.name}>{file.name}</p>
      <div className="flex items-center gap-2 tabular-nums text-muted-foreground">
        <span>{clock(position)}</span>
        <input type="range" aria-label="Posição da música" min="0" max={duration} step="0.1"
          className="min-w-0 flex-1 accent-primary" disabled={!duration || !ready} value={position}
          onChange={(event) => {
            const seconds = Number(event.target.value);
            player.current.audio.currentTime = seconds;
            setPosition(seconds);
          }} />
        <span>{clock(duration)}</span>
      </div>
      <div className="flex items-center gap-1">
        <Button type="button" variant="secondary" size="sm" disabled={!ready} className="flex-1 px-1.5"
          onClick={() => playing ? player.current.audio.pause() : player.current.play()}>
          {playing ? <Pause /> : <Play />}
          {!ready ? "Preparando…" : playing ? "Pausar arquivo" : "Reproduzir arquivo"}
        </Button>
        <Button type="button" variant="outline" size="icon" className="size-8 aria-pressed:bg-primary/20"
          title="Repetir arquivo" aria-label="Repetir arquivo" aria-pressed={repeat} onClick={() => setRepeat(!repeat)}>
          <Repeat />
        </Button>
        <Button type="button" variant="outline" size="icon" className="size-8 text-destructive"
          title="Parar arquivo" aria-label="Parar arquivo" onClick={() => player.current?.stop()}>
          <Square />
        </Button>
      </div>
      <div className="flex items-center gap-2 text-muted-foreground">
        <Button type="button" variant="ghost" size="icon" className="size-8" disabled={deafened}
          title={toggleSound} aria-label={toggleSound} aria-pressed={muted} onClick={() => setMuted(!muted)}>
          {muted || deafened || !volume ? <VolumeX /> : <Volume2 />}
        </Button>
        <input type="range" aria-label="Volume da música para mim" min="0" max="100" value={volume}
          className="min-w-0 flex-1 accent-primary" disabled={deafened || muted}
          onChange={(event) => setVolume(Number(event.target.value))} />
        <span>{deafened || muted ? "Sem som" : `${volume}%`}</span>
      </div>
    </div>
  );
}
