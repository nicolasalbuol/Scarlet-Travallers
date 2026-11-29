import React from "react";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { listEvents } from "@/table/api/tables";
import { describeEvent } from "@/table/lib/tables";

export default function HistoryPanel({ table }) {
  const eventsQuery = useQuery({ queryKey: ["st-events", table.id], queryFn: () => listEvents(table.id) });

  if (eventsQuery.isLoading) return <Skeleton className="h-40 rounded-xl" />;
  if (eventsQuery.isError) {
    return (
      <div role="alert" className="text-sm text-muted-foreground">
        Não foi possível carregar o histórico.{" "}
        <Button variant="link" size="sm" onClick={() => eventsQuery.refetch()} className="px-1">
          <RefreshCw className="w-3 h-3 mr-1" aria-hidden="true" /> Tentar de novo
        </Button>
      </div>
    );
  }
  const events = eventsQuery.data || [];
  if (events.length === 0) return <p className="text-sm text-muted-foreground">Nada registrado ainda.</p>;

  return (
    <ol className="bg-card border border-border rounded-xl divide-y divide-border" aria-label="Histórico da mesa">
      {events.map((e) => (
        <li key={e.id} className="flex items-baseline justify-between gap-3 p-3 text-sm">
          <span className="text-foreground">{describeEvent(e)}</span>
          <time dateTime={e.at} title={new Date(e.at).toLocaleString("pt-BR")} className="text-xs text-muted-foreground shrink-0">
            {formatDistanceToNow(new Date(e.at), { addSuffix: true, locale: ptBR })}
          </time>
        </li>
      ))}
    </ol>
  );
}
