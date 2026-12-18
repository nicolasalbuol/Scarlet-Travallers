import React, { useEffect, useReducer, useRef, useState } from "react";
import {
  AudioLines, Headphones, HeadphoneOff, Maximize2, Mic, MicOff, MonitorOff, MonitorUp,
  PhoneCall, PhoneOff, Video, VideoOff,
} from "lucide-react";
import { supabase } from "@/api/supabase";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { isOpen } from "@/features/scarlet-table/lib";
import MusicPanel from "@/features/scarlet-table/music/MusicPanel";

async function requestAccess(sessionId, signal) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { error: "Faça login para entrar na chamada." };
  const response = await fetch("/api/livekit/token", {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId }),
    signal,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.token || !data?.url) {
    return { error: data?.error || "A chamada está indisponível. Tente novamente." };
  }
  return data;
}

// O SDK anexa a faixa ao elemento e cuida da troca de conexão e da reprodução.
function MediaTrack({ track, video = false }) {
  const element = useRef(null);
  useEffect(() => {
    const node = element.current;
    track.attach(node);
    return () => { track.detach(node); };
  }, [track]);
  return video
    ? <video ref={element} autoPlay muted playsInline className="w-full h-full object-contain bg-black" />
    : <audio ref={element} autoPlay />;
}

function VideoTile({ publication, participant }) {
  const kind = publication.source === "screen_share" ? "Tela" : "Câmera";
  const name = `${kind} de ${participant.name || "participante"}`;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="relative aspect-video rounded-md overflow-hidden" aria-label={`Ampliar ${name}`}>
          <MediaTrack track={publication.track} video />
          <Maximize2 aria-hidden="true" className="absolute top-1 right-1 h-4 w-4 text-white drop-shadow" />
          <span className="absolute bottom-0 inset-x-0 truncate bg-black/70 text-xs text-white px-1">{name}</span>
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-5xl p-3" aria-describedby={undefined}>
        <DialogTitle className="text-sm truncate pr-8">{name}</DialogTitle>
        <div className="h-[min(70dvh,60vw)]">
          <MediaTrack track={publication.track} video />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Control({ label, icon: Icon, active, disabled, onClick, danger }) {
  return (
    <Button
      type="button" size="icon" variant={danger ? "destructive" : "secondary"}
      className={active ? "bg-primary/20 text-primary hover:bg-primary/30" : ""}
      title={label} aria-label={label} aria-pressed={active} disabled={disabled} onClick={onClick}
    >
      <Icon aria-hidden="true" />
    </Button>
  );
}

function ConnectedCall({ room, events, onLeave }) {
  const [deafened, setDeafened] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [, refresh] = useReducer((rev) => rev + 1, 0);

  useEffect(() => {
    const changes = [
      events.ParticipantConnected, events.ParticipantDisconnected, events.ActiveSpeakersChanged,
      events.TrackSubscribed, events.TrackUnsubscribed, events.LocalTrackPublished, events.LocalTrackUnpublished,
      events.TrackMuted, events.TrackUnmuted, events.AudioPlaybackStatusChanged, events.ConnectionStateChanged,
    ];
    for (const event of changes) room.on(event, refresh);
    refresh();
    return () => {
      for (const event of changes) room.off(event, refresh);
    };
  }, [room, events]);

  const local = room.localParticipant;
  const participants = [local, ...room.remoteParticipants.values()];
  const videos = participants.flatMap((participant) =>
    [...participant.videoTrackPublications.values()]
      .filter((publication) => publication.track && !publication.isMuted)
      .map((publication) => ({ participant, publication }))
  );
  const reconnecting = room.state !== "connected";
  const busy = pending || reconnecting;
  const microphone = local.isMicrophoneEnabled;
  const camera = local.isCameraEnabled;
  const sharing = local.isScreenShareEnabled;
  const toggleScreen = () => {
    // Desligar a tela pelo atalho do SDK também encerraria a faixa de música do mestre.
    const screen = local.getTrackPublication("screen_share")?.track;
    if (sharing && screen) return local.unpublishTrack(screen);
    return local.setScreenShareEnabled(true, { audio: false });
  };

  const change = async (device, operation) => {
    setPending(true);
    setError("");
    try {
      await operation();
    } catch (err) {
      setError(err.name === "NotAllowedError"
        ? `Permissão negada ou cancelada para ${device}.`
        : `Não foi possível alterar ${device}. Confira o dispositivo e as permissões.`);
    } finally {
      setPending(false);
    }
  };

  const toggleSound = () => change("o áudio", async () => {
    if (!deafened && microphone) await local.setMicrophoneEnabled(false);
    // Ao voltar a ouvir, só uma ação explícita pode reabrir o microfone.
    setDeafened(!deafened);
  });

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-xs text-primary" role="status">
        <PhoneCall aria-hidden="true" className="w-4 h-4" />
        <span>{reconnecting ? "Reconectando…" : `Na chamada · ${participants.length}`}</span>
        {deafened && <span className="text-muted-foreground">Som desligado</span>}
      </div>
      <ul className="max-h-24 overflow-y-auto space-y-1" aria-label="Participantes da chamada">
        {participants.map((p) => (
          <li key={p.identity} className={`flex items-center gap-2 text-xs ${p.isSpeaking ? "text-primary" : "text-foreground"}`}>
            {p.isSpeaking ? <AudioLines aria-label="Falando" className="size-4 shrink-0" />
              : p.isMicrophoneEnabled ? <Mic aria-label="Microfone ligado" className="size-4 shrink-0" />
                : <MicOff aria-label="Microfone desligado" className="size-4 shrink-0 text-muted-foreground" />}
            <span className="truncate">{p.name || "Participante"}{p.isLocal && " (você)"}</span>
            {!p.isLocal && !deafened && [...p.audioTrackPublications.values()].map((pub) =>
              pub.source !== "screen_share_audio" && pub.track && <MediaTrack key={pub.trackSid} track={pub.track} />
            )}
          </li>
        ))}
      </ul>
      {videos.length > 0 && (
        <div className="grid grid-cols-2 gap-1 max-h-36 overflow-y-auto">
          {videos.map(({ participant, publication }) => (
            <VideoTile key={publication.trackSid} participant={participant} publication={publication} />
          ))}
        </div>
      )}
      {!deafened && !room.canPlaybackAudio && (
        <Button type="button" size="sm" variant="outline" onClick={() => change("o áudio", () => room.startAudio())}>
          Permitir reprodução de áudio
        </Button>
      )}
      <div className="flex gap-1 justify-between" role="group" aria-label="Controles da chamada">
        <Control label={microphone ? "Silenciar microfone" : "Ativar microfone"} icon={microphone ? Mic : MicOff}
          active={microphone} disabled={busy || deafened} onClick={() => change("o microfone", () => local.setMicrophoneEnabled(!microphone))} />
        <Control label={deafened ? "Voltar a ouvir" : "Ensurdecer"} icon={deafened ? HeadphoneOff : Headphones}
          active={deafened} disabled={busy} onClick={toggleSound} />
        <Control label={camera ? "Desligar câmera" : "Ativar câmera"} icon={camera ? Video : VideoOff}
          active={camera} disabled={busy} onClick={() => change("a câmera", () => local.setCameraEnabled(!camera))} />
        {navigator.mediaDevices?.getDisplayMedia && (
          <Control label={sharing ? "Parar de compartilhar" : "Compartilhar tela"} icon={sharing ? MonitorOff : MonitorUp}
            active={sharing} disabled={busy} onClick={() => change("a tela", toggleScreen)} />
        )}
        <Control label="Sair da chamada" icon={PhoneOff} danger onClick={onLeave} />
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <MusicPanel room={room} events={events} deafened={deafened} />
    </div>
  );
}

function OpenCall({ sessionId }) {
  const attempt = useRef(null);
  const [joining, setJoining] = useState(false);
  const [connection, setConnection] = useState(null);
  const [error, setError] = useState("");

  // Uma troca de sessão, o encerramento da mesa e a navegação também desligam a chamada.
  useEffect(() => () => attempt.current?.abort(), []);

  const leave = (message = "") => {
    attempt.current?.abort();
    attempt.current = null;
    setConnection(null);
    setJoining(false);
    setError(message);
  };

  const join = async () => {
    if (attempt.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    attempt.current = controller;
    setJoining(true);
    setError("");
    try {
      const [access, { Room, RoomEvent }] = await Promise.all([
        requestAccess(sessionId, signal), import("livekit-client"),
      ]);
      if (signal.aborted) return;
      if (access.error) return leave(access.error);
      const room = new Room({ adaptiveStream: true, dynacast: true, publishDefaults: { stopMicTrackOnMute: true } });
      signal.addEventListener("abort", () => { void room.dispose(); }, { once: true });
      await room.connect(access.url, access.token);
      if (signal.aborted) return;
      room.once(RoomEvent.Disconnected, () => {
        if (!signal.aborted) leave("A chamada foi desconectada. Você pode entrar de novo.");
      });
      setConnection({ room, events: RoomEvent });
      setJoining(false);
    } catch {
      if (!signal.aborted) leave("Não foi possível entrar na chamada. Confira a conexão e tente de novo.");
    }
  };

  if (connection) return <ConnectedCall {...connection} onLeave={() => leave()} />;
  return (
    <div className="space-y-2">
      <Button type="button" className="w-full" onClick={joining ? () => leave() : join} variant={joining ? "outline" : "default"}>
        <PhoneCall aria-hidden="true" /> {joining ? "Conectando… Cancelar" : "Entrar na chamada"}
      </Button>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export default function CallPanel({ sessionId, status }) {
  return (
    <section aria-label="Chamada da mesa" className="rounded-xl border border-border bg-card p-3">
      {isOpen({ status }) ? <OpenCall key={sessionId} sessionId={sessionId} /> : (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <PhoneCall className="w-4 h-4 shrink-0" aria-hidden="true" />
          {status === "ended" ? "Chamada encerrada" : "Chamada disponível ao iniciar a sessão"}
        </p>
      )}
    </section>
  );
}
