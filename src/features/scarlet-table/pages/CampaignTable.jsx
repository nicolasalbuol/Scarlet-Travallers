import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { canAccess, isMaster, memberOf } from "@/lib/campaigns";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { answerAttendance, listAttendance, listSessions } from "@/features/scarlet-table/api";
import { countAnswers, formatWhen, groupSessions } from "@/features/scarlet-table/lib";
import { AttendanceButtons, LoadError, StatusBadge, TableHeader } from "@/features/scarlet-table/components/ui";
import SessionFormDialog from "@/features/scarlet-table/components/SessionFormDialog";
import ChannelsArea from "@/features/scarlet-table/components/ChannelsArea";

export default function CampaignTable() {
  const { campaignId } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);

  const campaignQuery = useQuery({
    queryKey: ["campaign", campaignId],
    queryFn: () => base44.entities.Campanha.get(campaignId),
    enabled: !!user,
  });
  const sessionsQuery = useQuery({
    queryKey: ["table-sessions", campaignId],
    queryFn: () => listSessions(campaignId),
    enabled: !!user,
    retry: false,
  });
  const sessionIds = (sessionsQuery.data || []).map((s) => s.id);
  const attendanceQuery = useQuery({
    queryKey: ["table-attendance", campaignId, sessionIds.join(",")],
    queryFn: () => listAttendance(sessionIds),
    enabled: sessionIds.length > 0,
  });

  const answerMutation = useMutation({
    mutationFn: ({ id, answer }) => answerAttendance(id, answer),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["table-attendance", campaignId] }),
    onError: (e) => toast.error(e.message),
  });

  const campaign = campaignQuery.data;
  const back = { to: "/table", label: "Mesa" };

  if (campaignQuery.isLoading || sessionsQuery.isLoading) {
    return (
      <div className="p-4 lg:p-8 max-w-5xl mx-auto space-y-4">
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-48 rounded-xl" />
      </div>
    );
  }
  if (sessionsQuery.isError) {
    return (
      <div className="p-4 lg:p-8 max-w-5xl mx-auto">
        <TableHeader title="Mesa" back={back} />
        <LoadError error={sessionsQuery.error} onRetry={() => sessionsQuery.refetch()} />
      </div>
    );
  }
  if (!campaign || !canAccess(campaign, user)) {
    return (
      <div className="p-4 lg:p-8 max-w-5xl mx-auto">
        <TableHeader title="Mesa" back={back} />
        <p role="alert" className="text-sm text-muted-foreground">Campanha não encontrada, ou você não participa dela.</p>
      </div>
    );
  }

  const master = isMaster(campaign, user);
  const me = memberOf(campaign, user);
  const attendance = attendanceQuery.data || [];
  const myAnswer = (id) => attendance.find((a) => a.session_id === id && a.user_id === user?.id)?.answer;
  const { open, upcoming, history } = groupSessions(sessionsQuery.data);

  const renderSession = (s) => {
    const counts = countAnswers(attendance, s.id);
    return (
      <li key={s.id} className="flex flex-wrap items-center gap-3 p-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link to={`/table/${campaignId}/session/${s.id}`} className="font-medium text-foreground break-words hover:text-primary">
              {s.title}
            </Link>
            <StatusBadge status={s.status} />
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {s.scheduled_at ? formatWhen(s.scheduled_at) : "Sem data"}
            {s.status !== "ended" && ` · ${counts.yes} vão · ${counts.maybe} talvez · ${counts.no} não vão`}
          </p>
        </div>
        {s.status !== "ended" && (
          <AttendanceButtons
            value={myAnswer(s.id)}
            disabled={answerMutation.isPending}
            onAnswer={(answer) => answerMutation.mutate({ id: s.id, answer })}
          />
        )}
      </li>
    );
  };

  const section = (id, label, list, empty) => (
    <section aria-labelledby={id} className="mb-8">
      <h2 id={id} className="font-cinzel text-sm tracking-[0.2em] uppercase text-muted-foreground mb-3">{label}</h2>
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="bg-card border border-border rounded-xl divide-y divide-border">{list.map(renderSession)}</ul>
      )}
    </section>
  );

  return (
    <div className="p-4 lg:p-8 max-w-5xl mx-auto">
      <TableHeader
        title={campaign.title || "Campanha"}
        subtitle={master ? "Você é o mestre desta mesa" : me?.character_name ? `Você joga com ${me.character_name}` : "Você é jogador desta mesa"}
        back={back}
        actions={
          master && (
            <Button onClick={() => setCreating(true)} className="bg-primary hover:bg-primary/90 text-primary-foreground">
              <Plus className="w-4 h-4 mr-2" aria-hidden="true" /> Nova sessão
            </Button>
          )
        }
      />

      {open.length > 0 && section("st-open", "Em andamento", open, "")}
      {section("st-upcoming", "Agendadas", upcoming, master ? "Nenhuma sessão agendada. Crie a próxima em \"Nova sessão\"." : "Nenhuma sessão agendada pelo mestre.")}
      {section("st-history", "Histórico", history, "Nenhuma sessão encerrada ainda.")}

      <section aria-labelledby="st-channels" className="mb-8">
        <h2 id="st-channels" className="font-cinzel text-sm tracking-[0.2em] uppercase text-muted-foreground mb-3">Canais</h2>
        <ChannelsArea campaignId={campaignId} userId={user?.id} master={master} />
      </section>

      <p className="text-xs text-muted-foreground">
        <Link to={`/campaigns/${campaignId}`} className="text-primary underline-offset-4 hover:underline">Página da campanha</Link>
        {" "}(jogadores, fichas e convites).
      </p>

      {master && (
        <SessionFormDialog
          open={creating}
          onOpenChange={setCreating}
          campaignId={campaignId}
          onSaved={() => queryClient.invalidateQueries({ queryKey: ["table-sessions"] })}
        />
      )}
    </div>
  );
}
