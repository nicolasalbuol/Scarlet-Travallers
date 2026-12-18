import React, { useCallback, useEffect, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CornerUpLeft, Lock, Pencil, SendHorizontal, SmilePlus, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteMessage, editMessage, listMessages, listReactions, sendMessage, toggleReaction, watchChannel,
} from "@/features/scarlet-table/api";
import { MESSAGES_PAGE, REACTIONS, groupReactions } from "@/features/scarlet-table/lib";
import { ConfirmAction } from "@/features/scarlet-table/components/ui";

const time = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** Chat de um canal: mensagens salvas no banco, chegando em tempo real. */
export default function ChatPanel({ channel, label, userId, master, readOnly, className = "" }) {
  const queryClient = useQueryClient();
  const [limit, setLimit] = useState(MESSAGES_PAGE);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [editing, setEditing] = useState(null); // { id, body }
  const request = useRef(null);
  const log = useRef(null);
  const [connected, setConnected] = useState(false);
  const isDirect = channel.kind === "direct";
  const destination = isDirect ? label : `#${label}`;

  const messagesQuery = useQuery({
    queryKey: ["table-messages", channel.id, userId, limit],
    queryFn: () => listMessages(channel.id, limit),
    placeholderData: keepPreviousData,
    refetchInterval: connected ? false : 5000,
    refetchOnWindowFocus: true,
  });
  const messages = [...(messagesQuery.data || [])].reverse(); // mais antiga primeiro
  const ids = messages.map((m) => m.id);
  const reactionsQuery = useQuery({
    queryKey: ["table-reactions", channel.id, userId, ids.join(",")],
    queryFn: () => listReactions(ids),
    enabled: ids.length > 0,
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
  });

  const refresh = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["table-messages", channel.id, userId] });
    queryClient.invalidateQueries({ queryKey: ["table-reactions", channel.id, userId] });
  }, [channel.id, userId, queryClient]);

  useEffect(() => watchChannel(channel.id, refresh, (status) => {
    setConnected(status === "SUBSCRIBED");
    if (status === "SUBSCRIBED") refresh();
  }), [channel.id, refresh]);
  const newest = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [newest]);

  const onError = (e) => toast.error(e.message);
  const sendMutation = useMutation({
    mutationFn: ({ body, replyId, id }) => sendMessage(channel.id, body, replyId, id),
    onSuccess: () => {
      setDraft("");
      setReplyTo(null);
      request.current = null;
      refresh();
    },
    onError,
  });
  const editMutation = useMutation({
    mutationFn: () => editMessage(editing.id, editing.body.trim()),
    onSuccess: () => {
      setEditing(null);
      refresh();
    },
    onError,
  });
  const deleteMutation = useMutation({ mutationFn: (id) => deleteMessage(id), onSuccess: refresh, onError });
  const reactMutation = useMutation({ mutationFn: ({ id, emoji }) => toggleReaction(id, emoji), onSuccess: refresh, onError });

  const send = () => {
    const body = draft.trim();
    const replyId = replyTo?.id;
    if (!body || readOnly || sendMutation.isPending) return;
    if (request.current?.body !== body || request.current.replyId !== replyId) {
      request.current = { body, replyId, id: crypto.randomUUID() };
    }
    sendMutation.mutate(request.current);
  };
  const byId = Object.fromEntries(messages.map((m) => [m.id, m]));

  return (
    <section aria-label={isDirect ? `Conversa com ${label}` : `Canal ${label}`} className={`flex min-h-0 min-w-0 flex-col rounded-xl border border-border bg-card ${className}`}>
      {channel.kind !== "public" && (
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2 text-sm font-medium">
          {isDirect ? <Lock aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-primary" /> : <Users aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />}
          <span className="truncate" title={destination}>{destination}</span>
          <span className="ml-auto shrink-0 text-xs text-muted-foreground">{isDirect ? "Só vocês dois" : "Grupo"}</span>
        </div>
      )}
      <div ref={log} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3" role="log" aria-live="polite" aria-label="Mensagens">
        {(messagesQuery.data || []).length >= limit && (
          <Button variant="ghost" size="sm" className="w-full" disabled={messagesQuery.isFetching} onClick={() => setLimit((n) => n + MESSAGES_PAGE)}>
            Carregar mensagens anteriores
          </Button>
        )}
        {messagesQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : messagesQuery.isError ? (
          <p role="alert" className="text-sm text-muted-foreground">Não foi possível carregar as mensagens.</p>
        ) : messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma mensagem ainda.</p>
        ) : (
          messages.map((m) => {
            const mine = m.author_id === userId;
            const deleted = !!m.deleted_at;
            const quoted = m.reply_to ? byId[m.reply_to] : null;
            return (
              <article key={m.id} className="group [overflow-wrap:anywhere]" aria-label={`Mensagem de ${m.author_name || "alguém"}`}>
                <p className="mb-0.5 text-xs text-muted-foreground">
                  <span className={`font-semibold ${mine ? "text-primary" : "text-foreground"}`}>{m.author_name || "Alguém"}</span>{" "}
                  <time dateTime={m.created_at}>{time(m.created_at)}</time>
                  {m.edited_at && !deleted && " · editada"}
                </p>
                {m.reply_to && (
                  <p className="text-xs text-muted-foreground border-l-2 border-primary/40 pl-2 my-1 truncate">
                    {quoted ? `${quoted.author_name}: ${quoted.body}` : "Resposta a uma mensagem anterior"}
                  </p>
                )}
                {editing?.id === m.id ? (
                  <form
                    className="flex gap-2 mt-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (editing.body.trim()) editMutation.mutate();
                    }}
                  >
                    <Textarea
                      aria-label="Editar mensagem"
                      value={editing.body}
                      onChange={(e) => setEditing({ ...editing, body: e.target.value })}
                      maxLength={4000}
                      rows={2}
                      className="bg-background"
                    />
                    <div className="flex flex-col gap-1">
                      <Button type="submit" size="sm" disabled={editMutation.isPending}>Salvar</Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
                    </div>
                  </form>
                ) : (
                  <p className={`text-sm whitespace-pre-wrap break-words ${deleted ? "italic text-muted-foreground" : "text-foreground"}`}>{m.body}</p>
                )}
                {!deleted && (
                  <div className="flex flex-wrap items-center gap-1 mt-1">
                    {groupReactions(reactionsQuery.data, m.id, userId).map((r) => (
                      <button
                        key={r.emoji}
                        type="button"
                        aria-pressed={r.mine}
                        aria-label={`${r.emoji} ${r.count}`}
                        onClick={() => reactMutation.mutate({ id: m.id, emoji: r.emoji })}
                        className={`text-xs px-1.5 py-0.5 rounded-full border ${r.mine ? "border-primary bg-primary/15" : "border-border"}`}
                      >
                        {r.emoji} {r.count}
                      </button>
                    ))}
                    <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 focus-within:opacity-100">
                      <details className="relative">
                        <summary className="list-none cursor-pointer p-1 rounded hover:bg-muted" aria-label="Reagir">
                          <SmilePlus className="w-3.5 h-3.5" aria-hidden="true" />
                        </summary>
                        <div className="absolute bottom-full left-0 z-10 mb-1 flex gap-1 bg-popover border border-border rounded-lg p-1 shadow-lg">
                          {REACTIONS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              aria-label={`Reagir com ${emoji}`}
                              onClick={(e) => {
                                e.currentTarget.closest("details").open = false;
                                reactMutation.mutate({ id: m.id, emoji });
                              }}
                              className="p-1 rounded hover:bg-muted"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      </details>
                      <button type="button" className="p-1 rounded hover:bg-muted" aria-label="Responder" onClick={() => setReplyTo(m)}>
                        <CornerUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      {mine && (
                        <button type="button" className="p-1 rounded hover:bg-muted" aria-label="Editar" onClick={() => setEditing({ id: m.id, body: m.body })}>
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                      {(mine || master) && (
                        <ConfirmAction
                          title="Apagar a mensagem?"
                          description="O texto some para todos e não pode ser recuperado."
                          confirmLabel="Apagar"
                          destructive
                          onConfirm={() => deleteMutation.mutate(m.id)}
                        >
                          <button type="button" className="p-1 rounded hover:bg-muted text-destructive" aria-label="Apagar">
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </ConfirmAction>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      <form
        className="shrink-0 border-t border-border p-2 space-y-1"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        {replyTo && (
          <p className="text-xs text-muted-foreground flex items-center gap-2">
            <span className="truncate">Respondendo a {replyTo.author_name}: {replyTo.body}</span>
            <button type="button" aria-label="Cancelar resposta" onClick={() => setReplyTo(null)}>
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </p>
        )}
        <div className="flex gap-2">
          <Textarea
            aria-label={`Mensagem para ${destination}`}
            disabled={readOnly}
            readOnly={sendMutation.isPending}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            maxLength={4000}
            rows={1}
            placeholder={readOnly ? "Participante indisponível" : `Mensagem para ${destination}`}
            className="min-h-[2.5rem] min-w-0 resize-none bg-background"
          />
          <Button type="submit" size="icon" disabled={readOnly || !draft.trim() || sendMutation.isPending} aria-label="Enviar" className="bg-primary text-primary-foreground shrink-0">
            <SendHorizontal className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>
      </form>
    </section>
  );
}
