import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Copy, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createInvitation, listInvitations, revokeInvitation } from "@/table/api/tables";
import { INVITE_DURATIONS, ROLE_LABELS, inviteLink, inviteStatus } from "@/table/lib/tables";

const STATUS_LABELS = { expired: "Vencido", used_up: "Esgotado", revoked: "Cancelado" };

async function copyLink(code) {
  const link = inviteLink(code);
  try {
    await navigator.clipboard.writeText(link);
    toast.success("Link do convite copiado");
  } catch {
    toast.info(`Copie o link: ${link}`);
  }
}

export default function InvitationsPanel({ table }) {
  const queryClient = useQueryClient();
  const [role, setRole] = useState("player");
  const [hours, setHours] = useState("168");
  const invitesQuery = useQuery({ queryKey: ["st-invites", table.id], queryFn: () => listInvitations(table.id) });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["st-invites", table.id] });
    queryClient.invalidateQueries({ queryKey: ["st-events", table.id] });
  };

  const createMutation = useMutation({
    mutationFn: () => createInvitation(table.id, role, Number(hours)),
    onSuccess: (code) => {
      refresh();
      copyLink(code);
    },
    onError: (e) => toast.error(e.message),
  });
  const revokeMutation = useMutation({
    mutationFn: (id) => revokeInvitation(id),
    onSuccess: () => {
      refresh();
      toast.success("Convite cancelado");
    },
    onError: (e) => toast.error(e.message),
  });

  const now = new Date();
  const invites = invitesQuery.data || [];
  const active = invites.filter((i) => inviteStatus(i, now) === "active");
  const old = invites.filter((i) => inviteStatus(i, now) !== "active").slice(0, 10);

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          createMutation.mutate();
        }}
        className="bg-card border border-border rounded-xl p-4 flex flex-col sm:flex-row sm:items-end gap-3"
      >
        <div className="space-y-1.5">
          <Label htmlFor="st-invite-role">Convidar como</Label>
          <Select value={role} onValueChange={setRole}>
            <SelectTrigger id="st-invite-role" className="w-40 bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="player">Jogador</SelectItem>
              <SelectItem value="observer">Observador</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="st-invite-hours">Vale por</Label>
          <Select value={hours} onValueChange={setHours}>
            <SelectTrigger id="st-invite-hours" className="w-32 bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {INVITE_DURATIONS.map((d) => (
                <SelectItem key={d.hours} value={String(d.hours)}>
                  {d.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" disabled={createMutation.isPending} className="bg-primary hover:bg-primary/90 text-primary-foreground sm:ml-auto">
          <Plus className="w-4 h-4 mr-2" aria-hidden="true" /> Criar convite
        </Button>
      </form>
      <p className="text-xs text-muted-foreground -mt-3">
        Convite de jogador também coloca a pessoa na campanha (sem ficha). Observador só assiste e não vê a campanha.
        Cada convite serve para até 20 pessoas.
      </p>

      {invitesQuery.isLoading ? (
        <Skeleton className="h-24 rounded-xl" />
      ) : invitesQuery.isError ? (
        <div role="alert" className="text-sm text-muted-foreground">
          Não foi possível carregar os convites.{" "}
          <Button variant="link" size="sm" onClick={() => invitesQuery.refetch()} className="px-1">
            <RefreshCw className="w-3 h-3 mr-1" aria-hidden="true" /> Tentar de novo
          </Button>
        </div>
      ) : (
        <>
          <section aria-labelledby="st-active-invites">
            <h3 id="st-active-invites" className="text-sm font-semibold text-foreground mb-2">Convites ativos</h3>
            {active.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum convite ativo.</p>
            ) : (
              <ul className="bg-card border border-border rounded-xl divide-y divide-border">
                {active.map((inv) => (
                  <li key={inv.id} className="flex flex-wrap items-center gap-3 p-3">
                    <code className="font-mono tracking-widest text-foreground">{inv.code}</code>
                    <span className="text-xs text-muted-foreground flex-1 min-w-[12rem]">
                      {ROLE_LABELS[inv.role]} · vence em {new Date(inv.expires_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · usado {inv.uses}/{inv.max_uses}
                    </span>
                    <Button variant="outline" size="sm" onClick={() => copyLink(inv.code)} aria-label={`Copiar link do convite ${inv.code}`}>
                      <Copy className="w-4 h-4 mr-1" aria-hidden="true" /> Copiar link
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={revokeMutation.isPending}
                      onClick={() => revokeMutation.mutate(inv.id)}
                      aria-label={`Cancelar o convite ${inv.code}`}
                    >
                      <Ban className="w-4 h-4" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {old.length > 0 && (
            <section aria-labelledby="st-old-invites">
              <h3 id="st-old-invites" className="text-sm font-semibold text-muted-foreground mb-2">Convites antigos</h3>
              <ul className="text-xs text-muted-foreground space-y-1">
                {old.map((inv) => (
                  <li key={inv.id}>
                    <code className="font-mono line-through">{inv.code}</code> · {ROLE_LABELS[inv.role]} · {STATUS_LABELS[inviteStatus(inv, now)]}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
