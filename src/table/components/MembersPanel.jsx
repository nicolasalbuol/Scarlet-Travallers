import React from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Crown, LogOut, RefreshCw, UserMinus, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { listMembers, leaveTable, removeMember, setMemberRole, transferTable } from "@/table/api/tables";
import { ROLE_LABELS } from "@/table/lib/tables";
import ConfirmAction from "@/table/components/ConfirmAction";

export default function MembersPanel({ table, myId, isMaster, canOwn }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const membersQuery = useQuery({ queryKey: ["st-members", table.id], queryFn: () => listMembers(table.id) });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["st-members", table.id] });
    queryClient.invalidateQueries({ queryKey: ["st-characters", table.id] });
    queryClient.invalidateQueries({ queryKey: ["st-events", table.id] });
    queryClient.invalidateQueries({ queryKey: ["st-table", table.id] });
    queryClient.invalidateQueries({ queryKey: ["st-tables"] });
  };
  const useAction = (fn, success) =>
    useMutation({
      mutationFn: fn,
      onSuccess: () => {
        toast.success(success);
        refresh();
      },
      onError: (e) => toast.error(e.message),
    });

  const roleMutation = useAction(({ userId, role }) => setMemberRole(table.id, userId, role), "Papel alterado");
  const removeMutation = useAction((userId) => removeMember(table.id, userId), "Participante removido");
  const transferMutation = useAction((userId) => transferTable(table.id, userId), "Mesa transferida");
  const leaveMutation = useMutation({
    mutationFn: () => leaveTable(table.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["st-tables"] });
      toast.success("Você saiu da mesa");
      navigate("/mesas");
    },
    onError: (e) => toast.error(e.message),
  });

  if (membersQuery.isLoading) return <Skeleton className="h-40 rounded-xl" />;
  if (membersQuery.isError) {
    return (
      <div role="alert" className="text-sm text-muted-foreground">
        Não foi possível carregar os participantes.{" "}
        <Button variant="link" size="sm" onClick={() => membersQuery.refetch()} className="px-1">
          <RefreshCw className="w-3 h-3 mr-1" aria-hidden="true" /> Tentar de novo
        </Button>
      </div>
    );
  }

  const members = membersQuery.data || [];
  const busy = roleMutation.isPending || removeMutation.isPending || transferMutation.isPending;
  const isOwnerRow = (m) => m.user_id === table.owner_id;
  const amOwner = table.owner_id === myId;

  return (
    <div className="space-y-4">
      <ul className="bg-card border border-border rounded-xl divide-y divide-border" aria-label="Participantes">
        {members.map((m) => {
          const me = m.user_id === myId;
          const editable = isMaster && !me && !isOwnerRow(m);
          return (
            <li key={m.user_id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-foreground truncate flex items-center gap-1.5">
                  {m.display_name || "Sem nome"}
                  {me && <span className="text-xs text-muted-foreground">(você)</span>}
                  {isOwnerRow(m) && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary bg-primary/10 px-1.5 py-0.5 rounded-full">
                      <Crown className="w-3 h-3" aria-hidden="true" /> Dono
                    </span>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  Entrou em {new Date(m.joined_at).toLocaleDateString("pt-BR")}
                </p>
              </div>

              {editable ? (
                <Select
                  value={m.role}
                  onValueChange={(role) => roleMutation.mutate({ userId: m.user_id, role })}
                  disabled={busy}
                >
                  <SelectTrigger className="w-36 bg-background" aria-label={`Papel de ${m.display_name}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(ROLE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <span className="text-xs font-medium text-muted-foreground">{ROLE_LABELS[m.role] || m.role}</span>
              )}

              {canOwn && !me && (
                <ConfirmAction
                  title="Transferir a mesa?"
                  description={`${m.display_name} vira mestre e dono desta mesa: poderá excluí-la, duplicá-la e transferi-la. Você continua como mestre${amOwner ? ", mas deixa de ser o dono" : ""}.`}
                  confirmLabel="Transferir"
                  onConfirm={() => transferMutation.mutate(m.user_id)}
                >
                  <Button variant="ghost" size="sm" disabled={busy || isOwnerRow(m)} aria-label={`Transferir a mesa para ${m.display_name}`}>
                    <KeyRound className="w-4 h-4" aria-hidden="true" />
                  </Button>
                </ConfirmAction>
              )}

              {editable && (
                <ConfirmAction
                  title="Tirar da mesa?"
                  description={`${m.display_name} perde o acesso a esta mesa. A pessoa continua na campanha e pode voltar com um novo convite.`}
                  confirmLabel="Tirar da mesa"
                  destructive
                  onConfirm={() => removeMutation.mutate(m.user_id)}
                >
                  <Button variant="ghost" size="sm" disabled={busy} aria-label={`Tirar ${m.display_name} da mesa`}>
                    <UserMinus className="w-4 h-4" aria-hidden="true" />
                  </Button>
                </ConfirmAction>
              )}
            </li>
          );
        })}
      </ul>

      {isMaster && (
        <p className="text-xs text-muted-foreground">
          Para virar jogador, a pessoa precisa participar da campanha. O mestre da campanha é sempre mestre de todas as mesas dela.
        </p>
      )}

      {!amOwner && members.some((m) => m.user_id === myId) && (
        <ConfirmAction
          title="Sair da mesa?"
          description="Você perde o acesso a esta mesa. Para voltar, vai precisar de um novo convite. Você continua na campanha."
          confirmLabel="Sair"
          destructive
          onConfirm={() => leaveMutation.mutate()}
        >
          <Button variant="outline" size="sm" disabled={leaveMutation.isPending}>
            <LogOut className="w-4 h-4 mr-2" aria-hidden="true" /> Sair da mesa
          </Button>
        </ConfirmAction>
      )}
    </div>
  );
}
