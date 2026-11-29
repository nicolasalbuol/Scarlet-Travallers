import React, { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Archive, Crown, Dices, Eye, Flag, LogIn, Plus, RefreshCw, Users } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { canAccess, isMaster } from "@/lib/campaigns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { acceptInvitation, listMyTables } from "@/table/api/tables";
import { ROLE_LABELS, countTablesByCampaign, normalizeCode } from "@/table/lib/tables";
import CreateTableDialog from "@/table/components/CreateTableDialog";

const ROLE_ICONS = { master: Crown, player: Users, observer: Eye };

export default function TablesDashboard() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Link de convite: /mesas?convite=CODIGO já chega com o código preenchido.
  const [code, setCode] = useState(() => normalizeCode(searchParams.get("convite")));
  const [creating, setCreating] = useState(null); // null = fechado; "" = sem campanha escolhida; id = campanha

  const tablesQuery = useQuery({ queryKey: ["st-tables"], queryFn: listMyTables, enabled: !!user, retry: false });
  const campaignsQuery = useQuery({
    queryKey: ["campaigns"],
    queryFn: () => base44.entities.Campanha.list("-created_date", 200),
    enabled: !!user?.email,
  });

  const tables = tablesQuery.data || [];
  const campaigns = useMemo(
    () => (campaignsQuery.data || []).filter((c) => canAccess(c, user)),
    [campaignsQuery.data, user]
  );
  const masterCampaigns = useMemo(() => campaigns.filter((c) => isMaster(c, user)), [campaigns, user]);
  const tablesPerCampaign = useMemo(() => countTablesByCampaign(tables), [tables]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["st-tables"] });

  const joinMutation = useMutation({
    mutationFn: async () => {
      const clean = normalizeCode(code);
      if (!clean) throw new Error("Digite o código do convite");
      const id = await acceptInvitation(clean);
      if (!id) throw new Error("Código inválido, vencido ou cancelado");
      return id;
    },
    onSuccess: (id) => {
      setCode("");
      refresh();
      queryClient.invalidateQueries({ queryKey: ["campaigns"] });
      toast.success("Você entrou na mesa!");
      navigate(`/mesas/${id}`);
    },
    onError: (e) => toast.error(e.message),
  });

  const notInstalled = tablesQuery.error?.notInstalled;

  return (
    <div className="p-4 lg:p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="font-cinzel text-2xl font-bold text-foreground flex items-center gap-2">
            <Dices className="w-6 h-6 text-primary" aria-hidden="true" />
            Mesas
          </h1>
          <p className="font-display italic text-muted-foreground -mt-0.5">Scarlet-Table</p>
        </div>
        {masterCampaigns.length > 0 && !notInstalled && (
          <Button onClick={() => setCreating("")} className="bg-primary hover:bg-primary/90 text-primary-foreground">
            <Plus className="w-4 h-4 mr-2" aria-hidden="true" /> Nova mesa
          </Button>
        )}
      </div>

      {notInstalled ? (
        <div role="alert" className="bg-card border border-border rounded-xl p-6 text-center">
          <AlertTriangle className="w-10 h-10 mx-auto mb-3 text-primary/70" aria-hidden="true" />
          <p className="font-cinzel font-semibold text-foreground">O Scarlet-Table ainda não foi ativado</p>
          <p className="text-sm text-muted-foreground mt-1">
            O banco de dados ainda não tem as tabelas das mesas. Um administrador precisa aplicar a atualização do banco.
          </p>
        </div>
      ) : (
        <>
          {/* Entrar por código */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              joinMutation.mutate();
            }}
            className="bg-card border border-border rounded-xl p-3 mb-6 flex flex-col sm:flex-row gap-2 sm:items-center"
          >
            <label htmlFor="st-invite-code" className="flex items-center gap-2 text-xs text-muted-foreground sm:mr-auto">
              <LogIn className="w-4 h-4 text-primary" aria-hidden="true" />
              Recebeu um convite para uma mesa? Entre com o código.
            </label>
            <div className="flex gap-2">
              <Input
                id="st-invite-code"
                value={code}
                onChange={(e) => setCode(normalizeCode(e.target.value))}
                placeholder="CÓDIGO"
                autoComplete="off"
                className="bg-background font-mono tracking-widest w-36"
              />
              <Button
                type="submit"
                variant="outline"
                disabled={joinMutation.isPending || !code}
                className="border-primary/30 text-primary"
              >
                Entrar
              </Button>
            </div>
          </form>

          {/* Minhas mesas */}
          <section aria-labelledby="st-my-tables" className="mb-10">
            <h2 id="st-my-tables" className="font-cinzel text-sm tracking-[0.2em] uppercase text-muted-foreground mb-3">
              Minhas mesas
            </h2>
            {tablesQuery.isLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-40 rounded-xl" />
                ))}
              </div>
            ) : tablesQuery.isError ? (
              <div role="alert" className="bg-card border border-border rounded-xl p-6 text-center text-sm text-muted-foreground">
                <p>Não foi possível carregar suas mesas.</p>
                <Button variant="outline" size="sm" onClick={() => tablesQuery.refetch()} className="mt-3">
                  <RefreshCw className="w-4 h-4 mr-2" aria-hidden="true" /> Tentar de novo
                </Button>
              </div>
            ) : tables.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground border border-dashed border-border rounded-xl">
                <Dices className="w-12 h-12 mx-auto mb-3 opacity-20" aria-hidden="true" />
                <p className="text-sm">Você ainda não está em nenhuma mesa.</p>
                <p className="text-xs mt-1">
                  {masterCampaigns.length > 0
                    ? "Crie uma mesa numa campanha sua, ou entre com um código de convite."
                    : "Peça um código de convite ao mestre da sua mesa."}
                </p>
              </div>
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {tables.map((t) => (
                  <TableCard key={t.id} table={t} />
                ))}
              </ul>
            )}
          </section>

          {/* Campanhas */}
          <section aria-labelledby="st-campaigns">
            <h2 id="st-campaigns" className="font-cinzel text-sm tracking-[0.2em] uppercase text-muted-foreground mb-3">
              Suas campanhas
            </h2>
            {campaignsQuery.isLoading ? (
              <Skeleton className="h-16 rounded-xl" />
            ) : campaignsQuery.isError ? (
              <p role="alert" className="text-sm text-muted-foreground">Não foi possível carregar suas campanhas.</p>
            ) : campaigns.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Você ainda não participa de nenhuma campanha.{" "}
                <Link to="/campaigns" className="text-primary underline-offset-4 hover:underline">
                  Ver campanhas
                </Link>
              </p>
            ) : (
              <ul className="bg-card border border-border rounded-xl divide-y divide-border">
                {campaigns.map((c) => {
                  const master = isMaster(c, user);
                  const n = tablesPerCampaign[c.id] || 0;
                  return (
                    <li key={c.id} className="flex items-center gap-3 p-3">
                      <Flag className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <Link to={`/campaigns/${c.id}`} className="font-medium text-foreground truncate block hover:text-primary">
                          {c.title || "Campanha sem nome"}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {master ? "Você é o mestre" : "Você participa"} · {n} mesa{n === 1 ? "" : "s"}
                        </p>
                      </div>
                      {master && (
                        <Button variant="outline" size="sm" onClick={() => setCreating(c.id)} className="border-primary/30 text-primary shrink-0">
                          <Plus className="w-4 h-4 mr-1" aria-hidden="true" /> Criar mesa
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      <CreateTableDialog
        open={creating !== null}
        onOpenChange={(v) => !v && setCreating(null)}
        campaigns={masterCampaigns}
        defaultCampaignId={creating || ""}
        onCreated={refresh}
      />
    </div>
  );
}

function TableCard({ table }) {
  const RoleIcon = ROLE_ICONS[table.my_role] || Users;
  return (
    <li>
      <Link
        to={`/mesas/${table.id}`}
        className="block h-full bg-card border border-border rounded-xl overflow-hidden hover:border-primary/40 focus-visible:border-primary transition-colors"
      >
      <div className="h-20 bg-primary/10 relative">
        {table.cover_image ? (
          <img src={table.cover_image} alt="" className="w-full h-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Dices className="w-8 h-8 text-primary/30" aria-hidden="true" />
          </div>
        )}
        <span className="absolute top-2 right-2 flex items-center gap-1 text-[10px] font-semibold bg-card/90 text-primary px-2 py-0.5 rounded-full">
          <RoleIcon className="w-3 h-3" aria-hidden="true" /> {ROLE_LABELS[table.my_role] || table.my_role}
        </span>
        {table.archived_at && (
          <span className="absolute top-2 left-2 flex items-center gap-1 text-[10px] font-semibold bg-card/90 text-muted-foreground px-2 py-0.5 rounded-full">
            <Archive className="w-3 h-3" aria-hidden="true" /> Arquivada
          </span>
        )}
      </div>
      <div className="p-3">
        <p className="font-cinzel font-semibold text-foreground truncate">{table.name}</p>
        <p className="text-xs text-muted-foreground truncate mt-0.5">{table.campaign_title || "Campanha"}</p>
        <p className="flex items-center gap-1 mt-2 text-[10px] text-muted-foreground">
          <Users className="w-3 h-3" aria-hidden="true" /> {table.members} participante{table.members === 1 ? "" : "s"}
          {table.session_state === "live" && <span className="ml-auto text-primary font-semibold">● Sessão em andamento</span>}
        </p>
      </div>
      </Link>
    </li>
  );
}
