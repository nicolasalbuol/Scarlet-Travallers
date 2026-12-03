import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Crown, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { canAccess, isMaster } from "@/lib/campaigns";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { answerAttendance, deleteSession, getSession, listAttendance, setSessionStatus, updateSession } from "@/features/scarlet-table/api";
import { ANSWER_LABELS, formatWhen, statusActions } from "@/features/scarlet-table/lib";
import { AttendanceButtons, ConfirmAction, LoadError, StatusBadge, TableHeader } from "@/features/scarlet-table/components/ui";
import SessionFormDialog from "@/features/scarlet-table/components/SessionFormDialog";

export default function SessionRoom() {
  const { campaignId, sessionId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [journal, setJournal] = useState("");

  const campaignQuery = useQuery({
    queryKey: ["campaign", campaignId],
    queryFn: () => base44.entities.Campanha.get(campaignId),
    enabled: !!user,
  });
  const sessionQuery = useQuery({
    queryKey: ["table-session", sessionId],
    queryFn: () => getSession(sessionId),
    enabled: !!user,
    retry: false,
    refetchOnWindowFocus: true, // o mestre pode ter mudado o estado enquanto a aba estava fora
  });
  const attendanceQuery = useQuery({
    queryKey: ["table-attendance", campaignId, sessionId],
    queryFn: () => listAttendance([sessionId]),
    enabled: !!sessionQuery.data,
  });

  const session = sessionQuery.data;
  useEffect(() => setJournal(session?.journal || ""), [session?.id, session?.journal]);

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
    <div className="p-4 lg:p-8 max-w-5xl mx-auto">
      <TableHeader title={session.title} subtitle={campaign.title} back={back} />

      <section aria-label="Estado da sessão" className="bg-card border border-border rounded-xl p-4 mb-6 flex flex-wrap items-center gap-3">
        <StatusBadge status={session.status} />
        <p className="text-sm text-muted-foreground flex-1 min-w-[12rem]">
          {session.scheduled_at && `Marcada para ${formatWhen(session.scheduled_at)}`}
          {session.started_at && ` · começou ${formatWhen(session.started_at)}`}
          {session.ended_at && ` · terminou ${formatWhen(session.ended_at)}`}
        </p>
        {master && (
          <div className="flex flex-wrap gap-2">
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

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div className="space-y-6">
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
        </div>

        <aside className="space-y-6">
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
        </aside>
      </div>

      {master && (
        <SessionFormDialog open={editing} onOpenChange={setEditing} campaignId={campaignId} session={session} onSaved={refresh} />
      )}
    </div>
  );
}
