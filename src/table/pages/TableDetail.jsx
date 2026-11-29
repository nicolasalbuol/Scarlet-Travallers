import React from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Archive, ArrowLeft, Dices, Play, RefreshCw, Square } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getTableOverview, listMembers, setSessionState } from "@/table/api/tables";
import { ROLE_LABELS, SESSION_LABELS } from "@/table/lib/tables";
import MembersPanel from "@/table/components/MembersPanel";
import InvitationsPanel from "@/table/components/InvitationsPanel";
import SettingsPanel from "@/table/components/SettingsPanel";
import HistoryPanel from "@/table/components/HistoryPanel";
import CharactersPanel from "@/table/components/CharactersPanel";

export default function TableDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const overview = useQuery({ queryKey: ["st-table", id], queryFn: () => getTableOverview(id), retry: false });
  const table = overview.data?.table;
  const role = overview.data?.role;
  const isMaster = role === "master";
  // Mesma consulta do painel de participantes (o React Query faz uma só).
  const membersQuery = useQuery({
    queryKey: ["st-members", id],
    queryFn: () => listMembers(id),
    enabled: !!table && !!role,
  });
  const isMember = (membersQuery.data || []).some((m) => m.user_id === user?.id);

  // Observador não enxerga a campanha (regra do Travellers): aí o nome fica de fora.
  const campaignQuery = useQuery({
    queryKey: ["campaign", table?.campaign_id],
    queryFn: () => base44.entities.Campanha.get(table.campaign_id),
    enabled: !!table?.campaign_id,
    retry: false,
  });

  const sessionMutation = useMutation({
    mutationFn: (state) => setSessionState(id, state),
    onSuccess: (_, state) => {
      queryClient.invalidateQueries({ queryKey: ["st-table", id] });
      queryClient.invalidateQueries({ queryKey: ["st-events", id] });
      queryClient.invalidateQueries({ queryKey: ["st-tables"] });
      toast.success(state === "live" ? "Sessão iniciada" : "Sessão encerrada");
    },
    onError: (e) => toast.error(e.message),
  });

  const back = (
    <Link to="/mesas" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary mb-4">
      <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Mesas
    </Link>
  );

  if (overview.isLoading) {
    return (
      <div className="p-4 lg:p-8 max-w-5xl mx-auto space-y-4">
        {back}
        <Skeleton className="h-32 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (overview.isError) {
    return (
      <div className="p-4 lg:p-8 max-w-5xl mx-auto">
        {back}
        <div role="alert" className="bg-card border border-border rounded-xl p-6 text-center">
          <AlertTriangle className="w-10 h-10 mx-auto mb-3 text-primary/70" aria-hidden="true" />
          <p className="font-cinzel font-semibold text-foreground">
            {overview.error?.notInstalled ? "O Scarlet-Table ainda não foi ativado" : "Não foi possível abrir a mesa"}
          </p>
          {!overview.error?.notInstalled && (
            <Button variant="outline" size="sm" onClick={() => overview.refetch()} className="mt-3">
              <RefreshCw className="w-4 h-4 mr-2" aria-hidden="true" /> Tentar de novo
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (!table || !role) {
    return (
      <div className="p-4 lg:p-8 max-w-5xl mx-auto">
        {back}
        <div role="alert" className="bg-card border border-border rounded-xl p-6 text-center">
          <Dices className="w-10 h-10 mx-auto mb-3 opacity-30" aria-hidden="true" />
          <p className="font-cinzel font-semibold text-foreground">Mesa não encontrada</p>
          <p className="text-sm text-muted-foreground mt-1">Ela pode ter sido excluída, ou você não participa dela.</p>
        </div>
      </div>
    );
  }

  const live = table.session_state === "live";

  return (
    <div className="p-4 lg:p-8 max-w-5xl mx-auto">
      {back}

      <header className="bg-card border border-border rounded-xl overflow-hidden mb-6">
        <div className="h-28 bg-primary/10 relative">
          {table.cover_image ? (
            <img src={table.cover_image} alt="" className="w-full h-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center">
              <Dices className="w-10 h-10 text-primary/30" aria-hidden="true" />
            </div>
          )}
        </div>
        <div className="p-4 flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="font-cinzel text-2xl font-bold text-foreground truncate">{table.name}</h1>
            <p className="text-sm text-muted-foreground">
              {campaignQuery.data?.title ? `${campaignQuery.data.title} · ` : ""}
              {table.rpg_system} · Você é {ROLE_LABELS[role]?.toLowerCase()}
            </p>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${live ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground"}`}>
                {live && <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" aria-hidden="true" />}
                {SESSION_LABELS[table.session_state]}
              </span>
              {table.archived_at && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                  <Archive className="w-3 h-3" aria-hidden="true" /> Arquivada
                </span>
              )}
            </p>
            {table.description && <p className="text-sm text-foreground/80 mt-3 whitespace-pre-line">{table.description}</p>}
          </div>
          {isMaster && !table.archived_at && (
            <Button
              onClick={() => sessionMutation.mutate(live ? "ended" : "live")}
              disabled={sessionMutation.isPending}
              variant={live ? "outline" : "default"}
              className={live ? "" : "bg-primary hover:bg-primary/90 text-primary-foreground"}
            >
              {live ? (
                <><Square className="w-4 h-4 mr-2" aria-hidden="true" /> Encerrar sessão</>
              ) : (
                <><Play className="w-4 h-4 mr-2" aria-hidden="true" /> {table.session_state === "ended" ? "Reabrir sessão" : "Iniciar sessão"}</>
              )}
            </Button>
          )}
        </div>
      </header>

      <Tabs key={table.id} defaultValue="members">
        <TabsList className="mb-4 flex-wrap h-auto">
          <TabsTrigger value="members">Participantes</TabsTrigger>
          <TabsTrigger value="characters">Fichas</TabsTrigger>
          {isMaster && <TabsTrigger value="invites">Convites</TabsTrigger>}
          {isMaster && <TabsTrigger value="settings">Configurações</TabsTrigger>}
          {isMaster && <TabsTrigger value="history">Histórico</TabsTrigger>}
        </TabsList>
        <TabsContent value="members">
          <MembersPanel table={table} myId={user?.id} isMaster={isMaster} canOwn={overview.data.canOwn} />
        </TabsContent>
        <TabsContent value="characters">
          <CharactersPanel table={table} role={role} user={user} isMember={isMember} />
        </TabsContent>
        {isMaster && (
          <>
            <TabsContent value="invites">
              <InvitationsPanel table={table} />
            </TabsContent>
            <TabsContent value="settings">
              <SettingsPanel table={table} canOwn={overview.data.canOwn} />
            </TabsContent>
            <TabsContent value="history">
              <HistoryPanel table={table} />
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}
