import React, { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { connectYoutube, embedUrl } from "./youtubePlayer";

const notices = {
  connecting: "Conectando ao YouTube…",
  manual: "Sincronização indisponível. Use os controles do vídeo.",
  blocked: "O YouTube não iniciou. Toque em reproduzir no vídeo.",
  error: "Não foi possível reproduzir este vídeo na mesa.",
};

function Player({ source, master, deafened, onPlayback, playback }) {
  const container = useRef(null);
  const frame = useRef(null);
  const controls = useRef(null);
  const saved = useRef(null);
  const send = useRef(onPlayback);
  const [inView, setInView] = useState(false);
  const [foreground, setForeground] = useState(!document.hidden);
  const [state, setState] = useState({ status: "connecting" });
  const active = !deafened && inView && foreground;

  useEffect(() => { send.current = onPlayback; }, [onPlayback]);

  useEffect(() => {
    const observeTab = () => setForeground(!document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      setInView(entry.intersectionRatio > 0.5);
    }, { threshold: [0, 0.5, 0.51, 1] });
    observer.observe(container.current);
    document.addEventListener("visibilitychange", observeTab);
    return () => {
      document.removeEventListener("visibilitychange", observeTab);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    // Desmontar o iframe garante silêncio mesmo quando o YouTube não aceita comandos.
    if (!active) {
      if (master && saved.current?.playing) {
        saved.current.playing = false;
        send.current?.({ ...saved.current });
      }
      return;
    }
    setState({ status: "connecting" });
    controls.current = connectYoutube(frame.current, master, {
      onState: setState,
      onPlayback: (snapshot) => send.current?.(snapshot),
    });
    return () => {
      saved.current = controls.current.destroy();
      controls.current = null;
    };
  }, [active, master]);

  useEffect(() => { controls.current?.receivePlayback(playback); }, [active, playback]);

  const label = master
    ? (state.playing ? "Pausar vídeo" : "Reproduzir vídeo")
    : (state.following ? "Pausar para mim" : "Acompanhar mestre");
  const waiting = state.following && !playback?.playing;
  return (
    <div className="space-y-2 text-xs text-muted-foreground">
      <div ref={container} className="flex h-[200px] w-full min-w-[200px] items-center justify-center rounded-md bg-black text-center">
        {active ? (
          <iframe ref={frame} title="Vídeo do YouTube" className="h-full w-full border-0"
            src={embedUrl(source.id, saved.current?.position)}
            referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; fullscreen" />
        ) : (
          <span className="p-3">{deafened ? "Som desligado. Vídeo pausado." : "Mantenha o vídeo visível para reproduzir."}</span>
        )}
      </div>
      {active && (
        <>
          {state.status !== "manual" && state.status !== "error" && (
            <Button type="button" size="sm" variant="outline" className="w-full text-xs"
              disabled={state.status === "connecting"} onClick={() => controls.current?.toggle()}>
              {label}
            </Button>
          )}
          <p role="status">{notices[state.status] || (waiting && "Aguardando o mestre iniciar o vídeo.")}</p>
        </>
      )}
    </div>
  );
}

export default function ServicePlayer(props) {
  const { source, master } = props;
  if (source?.provider !== "youtube" || !/^[\w-]{11}$/.test(source.id)) return null;
  return <Player key={`${source.id}:${master}`} {...props} />;
}
