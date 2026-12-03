import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Dices } from "lucide-react";
import { listSessions } from "@/features/scarlet-table/api";
import { isOpen } from "@/features/scarlet-table/lib";

/** Botão "Entrar na Mesa" da página da campanha; avisa quando há sessão em andamento. */
export default function EnterTableButton({ campaignId }) {
  // Se a Mesa ainda não estiver no banco, a consulta falha e o botão aparece sem o aviso.
  const { data } = useQuery({ queryKey: ["table-sessions", campaignId], queryFn: () => listSessions(campaignId), retry: false });
  const live = (data || []).find(isOpen);

  return (
    <Link
      to={live ? `/table/${campaignId}/session/${live.id}` : `/table/${campaignId}`}
      className="mt-4 flex items-center gap-3 rounded-lg border border-primary/40 bg-primary/10 px-4 py-3 hover:bg-primary/15 transition-colors"
    >
      <Dices className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
      <span className="font-cinzel font-semibold text-foreground">Entrar na Mesa</span>
      {live && (
        <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-primary">
          <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" aria-hidden="true" /> Sessão em andamento
        </span>
      )}
    </Link>
  );
}
