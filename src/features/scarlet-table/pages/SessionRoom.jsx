import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BookOpen, Crown, Map, MessagesSquare, Pencil, ScrollText, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { supabase } from "@/api/supabase";
import { useAuth } from "@/lib/AuthContext";
import { canAccess, isMaster } from "@/lib/campaigns";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { answerAttendance, deleteSession, getSession, listAttendance, setSessionStatus, updateSession } from "@/features/scarlet-table/api";
import { ANSWER_LABELS, formatWhen, statusActions } from "@/features/scarlet-table/lib";
import { AttendanceButtons, ConfirmAction, LoadError, StatusBadge, TableHeader } from "@/features/scarlet-table/components/ui";
import SessionFormDialog from "@/features/scarlet-table/components/SessionFormDialog";
import ChannelsArea from "@/features/scarlet-table/components/ChannelsArea";
import CallPanel from "@/features/scarlet-table/components/CallPanel";
import SessionSheet from "@/features/scarlet-table/components/SessionSheet";
import TableMap from "@/features/scarlet-table/map/TableMap";

const PANELS = [
  { id: "sheet", label: "Ficha", icon: ScrollText },
  { id: "map", label: "Mapa", icon: Map },
  { id: "chat", label: "Conversa", icon: MessagesSquare },
  { id: "session", label: "Sessão", icon: BookOpen },
];

function PanelTabs({ panel, setPanel, desktop = false }) {
  return (
    <nav aria-label="Painéis da mesa" className={desktop
      ? "hidden lg:flex shrink-0 gap-1 p-1 border-b"
      : "flex lg:hidden gap-1 shrink-0 border-t bg-card p-1 pb-[max(.25rem,env(safe-area-inset-bottom))]"}>
      {PANELS.filter(({ id }) => !desktop || id === "sheet" || id === "session").map(({ id, label, icon: Icon }) => (
        <button key={id} type="button" aria-pressed={panel === id} onClick={() => setPanel(id)}
          className="min-w-0 flex-1 flex flex-col lg:flex-row gap-1.5 items-center justify-center rounded-lg text-xs lg:text-sm py-2 text-muted-foreground hover:bg-muted aria-pressed:bg-primary/15 aria-pressed:text-accent">
          <Icon className="size-4" aria-hidden="true" />{label}
        </button>
      ))}
    </nav>
  );
}

export default function SessionRoom() {
  const { campaignId, sessionId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [journal, setJournal] = useState("");
  const [panel, setPanel] = useState("map");
  const [side, setSide] = useState("sheet");
  const showPanel = (id) => {
    setPanel(id);
    if (id === "sheet" || id === "session") setSide(id);
  };

  const campaignQuery = useQuery({
    queryKey: ["campaign", campaignId, user?.id],
    queryFn: () => base44.entities.Campanha.get(campaignId),
    enabled: !!user,
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });
  const sessionQuery = useQuery({
    queryKey: ["table-session", sessionId, user?.id],
    queryFn: () => getSession(sessionId),
    enabled: !!user,
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: 15000,
    refetchIntervalInBackground: true,
  });
  const attendanceQuery = useQuery({
    queryKey: ["table-attendance", campaignId, sessionId, user?.id],
    queryFn: () => listAttendance([sessionId]),
    enabled: !!sessionQuery.data,
    refetchInterval: 30000,
  });

  const session = sessionQuery.data;
  useEffect(() => setJournal(session?.journal || ""), [session?.id, session?.journal]);
  useEffect(() => {
    if (!session?.id) return;
    const channel = supabase.channel(`table-session-${sessionId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "table_sessions", filter: `id=eq.${sessionId}` },
        () => queryClient.invalidateQueries({ queryKey: ["table-session", sessionId] }))
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [queryClient, sessionId, session?.id]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["table-session", sessionId] });
    queryClient.invalidateQueries({ queryKey: ["table-sessions"] });
    queryClient.invalidateQueries({ queryKey: ["table-attendance", campaignId] });
  };
  const onError = (e) => toast.error(e.message);
  const statusMutation = useMutation({
    mutationFn: (status) => setSessionStatus(sessionId, status),
    onSuccess: () => refresh(),
    onError,
  });
  const journalMutation = useMutation({
    mutationFn: () => updateSession(sessionId, {
      title: session.title, description: session.description, scheduledAt: session.scheduled_at, journal,
    }),
    onSuccess: () => {
      toast.success("Diário salvo");
      refresh();
    },
    onError,
  });
  const deleteMutation = useMutation({
    mutationFn: () => deleteSession(sessionId),
    onSuccess: () => {
      toast.success("Sessão apagada");
      queryClient.invalidateQueries({ queryKey: ["table-sessions"] });
      navigate(`/table/${campaignId}`);
    },
    onError,
  });
  const answerMutation = useMutation({ mutationFn: (answer) => answerAttendance(sessionId, answer), onSuccess: refresh, onError });

  const back = { to: `/table/${campaignId}`, label: campaignQuery.data?.title || "Mesa da campanha" };

  if (sessionQuery.isLoading || campaignQuery.isLoading) {
    return (
      <div className="p-4 lg:p-8 max-w-5xl mx-auto space-y-4">
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }
  if (sessionQuery.isError) {
    return (
      <div className="p-4 lg:p-8 max-w-5xl mx-auto">
        <TableHeader title="Sessão" back={back} />
        <LoadError error={sessionQuery.error} onRetry={() => sessionQuery.refetch()} />
      </div>
    );
  }
  const campaign = campaignQuery.data;
  if (!session || !campaign || session.campaign_id !== campaignId || !canAccess(campaign, user)) {
    return (
      <div className="p-4 lg:p-8 max-w-5xl mx-auto">
        <TableHeader title="Sessão" back={back} />
        <p role="alert" className="text-sm text-muted-foreground">Sessão não encontrada, ou você não participa desta campanha.</p>
      </div>
    );
  }

  const master = isMaster(campaign, user);
  const attendance = attendanceQuery.data || [];
  const mine = attendance.find((a) => a.user_id === user?.id)?.answer;
  const ended = session.status === "ended";
  const busy = statusMutation.isPending;

  return (
    <main className="flex flex-col h-dvh overflow-hidden bg-background font-inter">
      <section aria-label="Estado da sessão" className="shrink-0 flex flex-wrap items-center gap-2 sm:gap-4 px-3 lg:px-5 py-2.5 border-b bg-card">
        <Link to={back.to} aria-label="Voltar à mesa da campanha" className="p-2 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0 flex-1 basis-24">
          <p className="text-[11px] tracking-widest text-muted-foreground truncate uppercase">{campaign.title}</p>
          <h1 className="font-cinzel font-bold text-base sm:text-xl truncate" title={session.title}>{session.title}</h1>
        </div>
        <StatusBadge status={session.status} />
        {master && (
          <div className="flex gap-1 items-center justify-end max-sm:w-full [&_button]:h-8 [&_button]:text-xs">
            {statusActions(session.status).map((a) =>
              a.to === "ended" ? (
                <ConfirmAction
                  key={a.to}
                  title="Encerrar a sessão?"
                  description="A sessão vai para o histórico e não pode ser reaberta. O diário continua editável."
                  confirmLabel="Encerrar"
                  onConfirm={() => statusMutation.mutate("ended")}
                >
                  <Button variant="outline" disabled={busy}>{a.label}</Button>
                </ConfirmAction>
              ) : (
                <Button
                  key={a.to}
                  disabled={busy}
                  onClick={() => statusMutation.mutate(a.to)}
                  className={a.to === "active" ? "bg-primary hover:bg-primary/90 text-primary-foreground" : ""}
                  variant={a.to === "active" ? "default" : "outline"}
                >
                  {a.label}
                </Button>
              ),
            )}
            <Button variant="ghost" size="icon" onClick={() => setEditing(true)} aria-label="Editar sessão">
              <Pencil className="w-4 h-4" aria-hidden="true" />
            </Button>
            {session.status === "scheduled" && (
              <ConfirmAction
                title="Apagar a sessão?"
                description="Ela ainda não começou, então pode ser apagada com as presenças. Isso não tem volta."
                confirmLabel="Apagar"
                destructive
                onConfirm={() => deleteMutation.mutate()}
              >
                <Button variant="ghost" size="icon" aria-label="Apagar sessão" className="text-destructive">
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </Button>
              </ConfirmAction>
            )}
          </div>
        )}
      </section>

      <div className="flex-1 min-h-0 grid grid-rows-[minmax(0,1fr)] grid-cols-1 lg:grid-cols-[clamp(15rem,20vw,21rem)_minmax(0,1fr)_clamp(18rem,23vw,23rem)] gap-2.5 p-2 lg:p-3">
        <aside aria-label="Ficha e sessão" className={`min-h-0 min-w-0 flex-col rounded-xl border bg-card overflow-hidden lg:flex ${panel === "sheet" || panel === "session" ? "flex" : "hidden"}`}>
          <PanelTabs panel={side} setPanel={showPanel} desktop />
          <div className="flex-1 overflow-y-auto p-4" hidden={side !== "sheet"}>
            <SessionSheet campaign={campaign} user={user} master={master} />
          </div>
          <div className="flex-1 overflow-y-auto space-y-5 p-3" hidden={side !== "session"}>
            <div className="text-xs text-muted-foreground space-y-1">
              {session.scheduled_at && <p>Marcada para {formatWhen(session.scheduled_at)}</p>}
              {session.started_at && <p>Início em {formatWhen(session.started_at)}</p>}
              {session.ended_at && <p>Fim em {formatWhen(session.ended_at)}</p>}
            </div>
            {session.description && <p className="text-sm text-foreground/90 whitespace-pre-line">{session.description}</p>}

            <section aria-labelledby="st-journal">
              <h2 id="st-journal" className="font-cinzel text-sm tracking-[0.2em] uppercase text-muted-foreground mb-2">Diário da sessão</h2>
              {master ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    journalMutation.mutate();
                  }}
                  className="space-y-2"
                >
                  <Textarea
                    aria-label="Diário da sessão"
                    value={journal}
                    onChange={(e) => setJournal(e.target.value)}
                    maxLength={20000}
                    rows={8}
                    placeholder="O que aconteceu nesta sessão. Os jogadores leem este diário."
                    className="bg-background"
                  />
                  <Button type="submit" variant="outline" disabled={journalMutation.isPending || journal === (session.journal || "")}>
                    Salvar diário
                  </Button>
                </form>
              ) : session.journal ? (
                <p className="text-sm text-foreground/90 whitespace-pre-line bg-card border border-border rounded-xl p-4">{session.journal}</p>
              ) : (
                <p className="text-sm text-muted-foreground">O mestre ainda não escreveu o diário desta sessão.</p>
              )}
            </section>

            {!ended && (
              <section aria-labelledby="st-my-attendance">
                <h2 id="st-my-attendance" className="font-cinzel text-sm tracking-[0.2em] uppercase text-muted-foreground mb-2">Sua presença</h2>
                <AttendanceButtons value={mine} disabled={answerMutation.isPending} onAnswer={(a) => answerMutation.mutate(a)} />
              </section>
            )}
            <section aria-labelledby="st-people">
              <h2 id="st-people" className="font-cinzel text-sm tracking-[0.2em] uppercase text-muted-foreground mb-2">Participantes</h2>
              <ul className="bg-card border border-border rounded-xl divide-y divide-border text-sm">
                <li className="p-3 flex items-center gap-2">
                  <Crown className="w-4 h-4 text-primary" aria-hidden="true" />
                  <span className="text-foreground">{campaign.master || campaign.master_email}</span>
                  <span className="text-xs text-muted-foreground ml-auto">Mestre</span>
                </li>
                {(campaign.members || []).map((m) => (
                  <li key={m.user_email} className="p-3">
                    <p className="text-foreground">{m.user_name || m.user_email}</p>
                    <p className="text-xs text-muted-foreground">{m.character_name || "Sem ficha vinculada"}</p>
                  </li>
                ))}
              </ul>
            </section>
            {attendance.length > 0 && (
              <section aria-labelledby="st-answers">
                <h2 id="st-answers" className="font-cinzel text-sm tracking-[0.2em] uppercase text-muted-foreground mb-2">Respostas</h2>
                <ul className="text-sm space-y-1">
                  {attendance.map((a) => (
                    <li key={a.user_id} className="flex justify-between gap-2">
                      <span className="text-foreground truncate">{a.display_name || "Alguém"}</span>
                      <span className="text-muted-foreground">{ANSWER_LABELS[a.answer]}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </aside>
        <div className={`min-h-0 min-w-0 lg:block ${panel === "map" ? "block" : "hidden"}`}>
          <TableMap sessionId={sessionId} status={session.status} campaign={campaign} user={user} master={master} />
        </div>
        <aside aria-label="Comunicação" className={`min-w-0 min-h-0 flex-col gap-2 overflow-y-auto lg:flex ${panel === "chat" ? "flex" : "hidden"}`}>
          <CallPanel sessionId={sessionId} status={session.status} />
          <section aria-label="Chat da mesa" className="flex-1 min-h-[14rem]">
            <ChannelsArea campaignId={campaignId} userId={user.id} master={master} compact />
          </section>
        </aside>
      </div>
      <PanelTabs panel={panel} setPanel={showPanel} />

      {master && (
        <SessionFormDialog open={editing} onOpenChange={setEditing} campaignId={campaignId} session={session} onSaved={refresh} />
      )}
    </main>
  );
}
