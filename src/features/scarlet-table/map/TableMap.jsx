import React, { useEffect, useRef, useState } from "react";
import { Crosshair, Grid3X3, ImagePlus, Loader2, Minus, Plus, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ConfirmAction } from "../components/ui";
import { useTableMap } from "./mapApi";
import MapDialog from "./MapDialog";
import Vault from "./Vault";

const COLS = 24;
const ROWS = 18;
const HOME = { x: 0, y: 0, zoom: 1 };
const ARROWS = { ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, 1] };
const clamp = (value, max) => Math.max(0, Math.min(value, max));
const bound = (value, limit) => Math.max(-limit, Math.min(value, limit));

// Busca a casa desocupada mais próxima do centro da área visível.
function freeCell(pieces, view, cell) {
  const occupied = new Set(pieces.map((piece) => piece.y * COLS + piece.x));
  let closest = Infinity;
  let position;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (occupied.has(y * COLS + x)) continue;
      const distance = Math.hypot(x + 0.5 - COLS / 2 + view.x / cell, y + 0.5 - ROWS / 2 + view.y / cell);
      if (distance < closest) {
        position = { x, y };
        closest = distance;
      }
    }
  }
  return position;
}

function MapTool({ label, icon: Icon, ...props }) {
  return (
    <Button type="button" size="icon" variant="ghost" className="size-8 shrink-0"
      title={label} aria-label={label} {...props}>
      <Icon className="size-4" aria-hidden="true" />
    </Button>
  );
}

export default function TableMap(props) {
  return <Board key={props.sessionId} {...props} />;
}

function Board({ sessionId, campaign, user, master, status }) {
  const ended = status === "ended";
  const { query, action } = useTableMap(sessionId, user.id, ended);
  const frame = useRef(null);
  const board = useRef(null);
  const dragging = useRef(null);
  const [view, setView] = useState(HOME);
  const [unit, setUnit] = useState(24);
  const [grid, setGrid] = useState(true);
  const [selectedId, setSelectedId] = useState(null);
  const [drag, setDrag] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [imageError, setImageError] = useState("");
  const cell = unit * view.zoom;
  const map = query.data;
  const selected = map?.tokens[selectedId];
  const pieces = Object.values(map?.tokens || {});
  const canEdit = master && !ended && !!map;
  const mine = (campaign.members || []).find((member) => member.user_email?.toLowerCase() === user.email?.toLowerCase());
  const canMove = (piece) => canEdit || (status === "active" && !!piece.character_id && piece.character_id === mine?.character_id);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setUnit(Math.min(width / COLS, height / ROWS));
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  function zoom(delta) {
    setView((prev) => {
      const next = Math.max(1, Math.min(5, prev.zoom + delta));
      return { x: prev.x * next / prev.zoom, y: prev.y * next / prev.zoom, zoom: next };
    });
  }

  function move(piece, x, y) {
    if (!canMove(piece) || action.isPending || (piece.x === x && piece.y === y)) return;
    action.mutate({ p_action: "move", p_token: piece.id, p_x: x, p_y: y, p_version: piece.version });
  }

  function startDrag(event, piece) {
    if (event.button !== 0 || !event.isPrimary) return;
    setSelectedId(piece?.id || null);
    if (piece && (!canMove(piece) || action.isPending)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, piece, view };
  }

  function pointerCell(event) {
    const { left, top } = board.current.getBoundingClientRect();
    return {
      x: clamp(Math.floor((event.clientX - left) / cell), COLS - 1),
      y: clamp(Math.floor((event.clientY - top) / cell), ROWS - 1),
    };
  }

  function updateDrag(event) {
    const start = dragging.current;
    if (start?.pointer !== event.pointerId) return;
    if (start.piece) {
      setDrag({ id: start.piece.id, ...pointerCell(event) });
    } else {
      setView({
        zoom: start.view.zoom,
        x: bound(start.view.x + event.clientX - start.x, cell * (COLS / 2 - 1)),
        y: bound(start.view.y + event.clientY - start.y, cell * (ROWS / 2 - 1)),
      });
    }
  }

  function endDrag(event) {
    const start = dragging.current;
    if (start?.pointer !== event.pointerId) return;
    dragging.current = null;
    setDrag(null);
    if (event.type === "pointerup" && start.piece) {
      const { x, y } = pointerCell(event);
      move(start.piece, x, y);
    }
  }

  const failedImage = imageError && imageError === map?.image_url;
  return (
    <section aria-label="Mapa da sessão" className="flex h-full min-h-0 min-w-0 flex-col rounded-xl border bg-card overflow-hidden">
      <div className="flex items-center gap-1 border-b p-2">
        <h2 className="font-cinzel font-semibold text-sm pl-1 mr-auto">Mapa</h2>
        {(action.isPending || query.isLoading) && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Sincronizando mapa" />}
        {canEdit && (
          <>
            <MapTool icon={ImagePlus} label="Alterar mapa" onClick={() => setDialog("image")} disabled={action.isPending} />
            <Button size="sm" variant="outline" className="h-8 gap-1.5 px-2 text-xs" disabled={action.isPending}
              onClick={() => setDialog("add")}>
              <UserPlus className="size-4" aria-hidden="true" />Adicionar peça
            </Button>
          </>
        )}
      </div>
      <div ref={frame} className="relative flex-1 overflow-hidden bg-[#091110] select-none touch-none cursor-grab active:cursor-grabbing"
        onPointerDown={(event) => startDrag(event)}
        onPointerMove={updateDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}>
        {map && (
          <div ref={board} className="absolute left-1/2 top-1/2 shadow-2xl"
            style={{ width: COLS * cell, height: ROWS * cell, transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px)` }}>
            {map.image_url && !failedImage ? (
              <img className="absolute inset-0 h-full w-full object-contain pointer-events-none" draggable={false}
                src={map.image_url} alt="Mapa da mesa" referrerPolicy="no-referrer" onError={() => setImageError(map.image_url)} />
            ) : <Vault />}
            {grid && (
              <div aria-hidden="true" className="absolute inset-0 pointer-events-none border-b border-r border-white/15" style={{
                backgroundImage: "linear-gradient(to right, #d4f4e42b 1px, transparent 1px),linear-gradient(to bottom, #d4f4e42b 1px, transparent 1px)",
                backgroundSize: `${cell}px ${cell}px`,
              }} />
            )}
            {pieces.map((piece) => {
              const pos = drag?.id === piece.id ? drag : piece;
              const active = piece.id === selectedId;
              return (
                <button key={piece.id} type="button" aria-label={`Peça ${piece.label}`} title={piece.label}
                  aria-pressed={active} className={cn(
                    "absolute flex justify-center items-center touch-none rounded-full border-2 font-bold leading-none shadow-lg",
                    piece.character_id ? "bg-emerald-950 border-emerald-300 text-emerald-100" : "bg-amber-950 border-amber-300 text-amber-100",
                    canMove(piece) ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
                    active && "ring-2 ring-white z-10"
                  )}
                  style={{ width: cell, height: cell, left: pos.x * cell, top: pos.y * cell, fontSize: Math.max(9, cell * 0.42) }}
                  onClick={() => setSelectedId(piece.id)}
                  onPointerDown={(event) => { event.stopPropagation(); startDrag(event, piece); }}
                  onKeyDown={(event) => {
                    const dir = ARROWS[event.key];
                    if (!dir || !canMove(piece)) return;
                    event.preventDefault();
                    setSelectedId(piece.id);
                    move(piece, clamp(piece.x + dir[0], COLS - 1), clamp(piece.y + dir[1], ROWS - 1));
                  }}>
                  {Array.from(piece.label)[0].toUpperCase()}
                </button>
              );
            })}
          </div>
        )}
        {query.isError && (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center bg-card/95 p-4 text-center text-sm"
            onPointerDown={(event) => event.stopPropagation()}>
            <p>{query.error.notInstalled ? "Falta ativar o mapa no banco da mesa." : "Não foi possível conectar ao mapa."}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => query.refetch()}>Tentar novamente</Button>
          </div>
        )}
        {failedImage && <p role="alert" className="absolute top-2 left-2 bg-card p-2 text-xs rounded">Falha ao abrir a imagem do mapa.</p>}
      </div>
      <div className="flex items-center gap-0.5 px-1.5 py-1 border-t">
        <div className="flex items-center min-w-0 flex-1 text-xs pl-1.5">
          {selected ? (
            <>
              <span className="truncate font-semibold" title={selected.label}>{selected.label}</span>
              {canEdit && (
                <ConfirmAction title="Remover peça?" description={`Remover ${selected.label} deste mapa?`}
                  confirmLabel="Remover" destructive onConfirm={() => {
                    action.mutate({ p_action: "remove", p_token: selected.id, p_version: selected.version });
                  }}>
                  <Button size="icon" variant="ghost" disabled={action.isPending} aria-label="Remover peça"
                    className="size-8 text-destructive shrink-0"><Trash2 className="size-3.5" /></Button>
                </ConfirmAction>
              )}
            </>
          ) : <span className="text-muted-foreground truncate">24 × 18</span>}
        </div>
        <MapTool icon={Grid3X3} label="Mostrar grade" aria-pressed={grid} onClick={() => setGrid(!grid)} />
        <MapTool icon={Minus} label="Afastar" disabled={view.zoom <= 1} onClick={() => zoom(-0.5)} />
        <span className="text-xs text-center w-10 tabular-nums">{Math.round(view.zoom * 100)}%</span>
        <MapTool icon={Plus} label="Aproximar" disabled={view.zoom >= 5} onClick={() => zoom(0.5)} />
        <MapTool icon={Crosshair} label="Centralizar mapa" onClick={() => setView(HOME)} />
      </div>
      {dialog && canEdit && (
        <MapDialog mode={dialog} campaign={campaign} map={map} action={action}
          position={freeCell(pieces, view, cell)} onClose={() => setDialog(null)} onSelected={setSelectedId} />
      )}
    </section>
  );
}
