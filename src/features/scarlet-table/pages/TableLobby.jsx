import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, Crown, Flag, ScrollText, Users } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { canAccess, isMaster, memberOf } from "@/lib/campaigns";
import { Skeleton } from "@/components/ui/skeleton";
import { listSessions } from "@/features/scarlet-table/api";
import { formatWhen, groupSessions } from "@/features/scarlet-table/lib";
import { LoadError, StatusBadge, TableHeader } from "@/features/scarlet-table/components/ui";

export default function TableLobby() {
  const { user } = useAuth();
  const campaignsQuery = useQuery({
    queryKey: ["campaigns"],
    queryFn: () => base44.entities.Campanha.list("-created_date", 200),
    enabled: !!user?.email,
  });
  const sessionsQuery = useQuery({ queryKey: ["table-sessions"], queryFn: () => listSessions(), enabled: !!user, retry: false });

  const campaigns = useMemo(() => (campaignsQuery.data || []).filter((c) => canAccess(c, user)), [campaignsQuery.data, user]);
  const byId = useMemo(() => Object.fromEntries(campaigns.map((c) => [c.id, c])), [campaigns]);
  const { open, upcoming } = groupSessions(sessionsQuery.data);

  return (
    <div className="p-4 lg:p-8 max-w-5xl mx-auto">
      <TableHeader title="Scarlet · Table" subtitle="Onde as sessões acontecem" />

      {sessionsQuery.isError ? (
        <LoadError error={sessionsQuery.error} onRetry={() => sessionsQuery.refetch()} />
      ) : (
        <>
          {open.length > 0 && (
            <section aria-labelledby="st-open" className="mb-8">
              <h2 id="st-open" className="font-cinzel text-sm tracking-[0.2em] uppercase text-primary mb-3">Sessão em andamento</h2>
              <ul className="space-y-2">
                {open.map((s) => (
                  <li key={s.id}>
                    <Link
                      to={`/table/${s.campaign_id}/session/${s.id}`}
                      className="flex items-center gap-3 bg-primary/10 border border-primary/40 rounded-xl p-4 hover:bg-primary/15 transition-colors"
                    >
                      <StatusBadge status={s.status} />
                      <div className="min-w-0 flex-1">
                        <p className="font-cinzel font-semibold text-foreground truncate">{s.title}</p>
                        <p className="text-xs text-muted-foreground truncate">{byId[s.campaign_id]?.title || "Campanha"}</p>
                      </div>
                      <span className="text-sm font-semibold text-primary">Entrar</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="st-upcoming" className="mb-8">
            <h2 id="st-upcoming" className="font-cinzel text-sm tracking-[0.2em] uppercase text-muted-foreground mb-3">Próximas sessões</h2>
            {sessionsQuery.isLoading ? (
              <Skeleton className="h-16 rounded-xl" />
            ) : upcoming.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma sessão marcada. O mestre agenda as sessões na mesa da campanha.</p>
            ) : (
              <ul className="bg-card border border-border rounded-xl divide-y divide-border">
                {upcoming.slice(0, 8).map((s) => (
                  <li key={s.id}>
                    <Link to={`/table/${s.campaign_id}/session/${s.id}`} className="flex items-center gap-3 p-3 hover:bg-primary/5">
                      <CalendarClock className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-foreground truncate">{s.title}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {byId[s.campaign_id]?.title || "Campanha"} · {s.scheduled_at ? formatWhen(s.scheduled_at) : "sem data"}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="st-campaigns">
            <h2 id="st-campaigns" className="font-cinzel text-sm tracking-[0.2em] uppercase text-muted-foreground mb-3">Suas mesas</h2>
            {campaignsQuery.isLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
              </div>
            ) : campaigns.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground border border-dashed border-border rounded-xl">
                <Flag className="w-12 h-12 mx-auto mb-3 opacity-20" aria-hidden="true" />
                <p className="text-sm">Você ainda não está em nenhuma campanha.</p>
                <Link to="/campaigns" className="text-sm text-primary underline-offset-4 hover:underline">Ver campanhas</Link>
              </div>
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {campaigns.map((c) => {
                  const master = isMaster(c, user);
                  const me = memberOf(c, user);
                  const live = open.some((s) => s.campaign_id === c.id);
                  return (
                    <li key={c.id}>
                      <Link
                        to={`/table/${c.id}`}
                        className="block h-full bg-card border border-border rounded-xl p-4 hover:border-primary/40 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-cinzel font-semibold text-foreground truncate">{c.title || "Campanha sem nome"}</p>
                          {live && <StatusBadge status="active" />}
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                          {master ? (
                            <><Crown className="w-3.5 h-3.5 text-primary" aria-hidden="true" /> Você é o mestre</>
                          ) : (
                            <><Users className="w-3.5 h-3.5" aria-hidden="true" /> Mestre: {c.master || c.master_email}</>
                          )}
                        </p>
                        {!master && (
                          <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                            <ScrollText className="w-3.5 h-3.5" aria-hidden="true" />
                            {me?.character_name ? `Sua ficha: ${me.character_name}` : "Sem ficha vinculada na campanha"}
                          </p>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
