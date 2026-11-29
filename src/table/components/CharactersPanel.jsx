import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, RefreshCw, ScrollText, UserRound } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import CharacterSheetBody from "@/components/sheet/CharacterSheetBody";
import { linkCharacter, listTableCharacters } from "@/table/api/tables";
import { characterLine } from "@/table/lib/tables";

/** Fichas do Travellers na mesa: escolher a sua e ver as dos outros (completa ou resumo, conforme o papel). */
export default function CharactersPanel({ table, role, user, isMember }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(null); // linha de st_table_characters aberta no painel lateral
  const [picked, setPicked] = useState("");

  const charactersQuery = useQuery({
    queryKey: ["st-characters", table.id],
    queryFn: () => listTableCharacters(table.id),
    refetchOnWindowFocus: true, // a ficha é editada no Travellers: ao voltar para a aba, relê
  });
  const canLink = isMember && (role === "master" || role === "player");
  const myCharactersQuery = useQuery({
    queryKey: ["characters", user?.email],
    queryFn: () => base44.entities.Character.filter({ created_by: user.email }, "-updated_date"),
    enabled: canLink && !!user?.email,
  });

  const linkMutation = useMutation({
    mutationFn: (characterId) => linkCharacter(table.id, characterId),
    onSuccess: (_, characterId) => {
      setPicked("");
      queryClient.invalidateQueries({ queryKey: ["st-characters", table.id] });
      queryClient.invalidateQueries({ queryKey: ["st-events", table.id] });
      toast.success(characterId ? "Ficha escolhida para esta mesa" : "Ficha tirada da mesa");
    },
    onError: (e) => toast.error(e.message),
  });

  if (charactersQuery.isLoading) return <Skeleton className="h-40 rounded-xl" />;
  if (charactersQuery.isError) {
    return (
      <div role="alert" className="text-sm text-muted-foreground">
        Não foi possível carregar as fichas.{" "}
        <Button variant="link" size="sm" onClick={() => charactersQuery.refetch()} className="px-1">
          <RefreshCw className="w-3 h-3 mr-1" aria-hidden="true" /> Tentar de novo
        </Button>
      </div>
    );
  }

  const rows = charactersQuery.data || [];
  const mine = rows.find((r) => r.is_mine);
  const myCharacters = myCharactersQuery.data || [];
  const choices = myCharacters.filter((c) => c.id !== mine?.character_id);

  return (
    <div className="space-y-6">
      {canLink && (
        <section aria-labelledby="st-my-character" className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h3 id="st-my-character" className="text-sm font-semibold text-foreground">Sua ficha nesta mesa</h3>
          {mine ? (
            <p className="text-sm text-foreground">
              Você joga com <strong>{mine.summary.name}</strong>.{" "}
              <Link to={`/character/${mine.character_id}`} className="text-primary underline-offset-4 hover:underline">
                Abrir ficha completa
              </Link>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Você ainda não escolheu uma ficha para esta mesa.</p>
          )}

          {myCharactersQuery.isLoading ? (
            <Skeleton className="h-9 w-64" />
          ) : myCharacters.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Você não tem fichas.{" "}
              <Link to="/character/new" className="text-primary underline-offset-4 hover:underline">
                Criar uma ficha
              </Link>
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {choices.length > 0 && (
                <>
                  <Select value={picked} onValueChange={setPicked}>
                    <SelectTrigger className="w-64 bg-background" aria-label="Escolher ficha">
                      <SelectValue placeholder={mine ? "Trocar por outra ficha" : "Escolha uma ficha sua"} />
                    </SelectTrigger>
                    <SelectContent>
                      {choices.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name || "Sem nome"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    onClick={() => linkMutation.mutate(picked)}
                    disabled={!picked || linkMutation.isPending}
                    className="bg-primary hover:bg-primary/90 text-primary-foreground"
                  >
                    Usar nesta mesa
                  </Button>
                </>
              )}
              {mine && (
                <Button variant="outline" onClick={() => linkMutation.mutate(null)} disabled={linkMutation.isPending}>
                  Tirar minha ficha
                </Button>
              )}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            A ficha não é copiada: a mesa mostra sempre a versão atual do Travellers. Para editar, abra a ficha completa.
          </p>
        </section>
      )}

      <section aria-labelledby="st-table-characters">
        <h3 id="st-table-characters" className="text-sm font-semibold text-foreground mb-2">Fichas na mesa</h3>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ninguém escolheu uma ficha ainda.</p>
        ) : (
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {rows.map((r) => (
              <li key={r.user_id} className="bg-card border border-border rounded-xl p-3 flex gap-3">
                {r.summary.image ? (
                  <img src={r.summary.image} alt="" className="w-14 h-14 rounded-lg object-cover shrink-0" />
                ) : (
                  <div className="w-14 h-14 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <UserRound className="w-6 h-6 text-primary/40" aria-hidden="true" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-cinzel font-semibold text-foreground truncate">{r.summary.name || "Sem nome"}</p>
                  <p className="text-xs text-muted-foreground truncate">{characterLine(r.summary)}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    de {r.display_name || "alguém"}{r.is_mine ? " (você)" : ""}
                  </p>
                  {r.sheet && (
                    <Button variant="link" size="sm" className="px-0 h-auto mt-1" onClick={() => setOpen(r)}>
                      <ScrollText className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> Ver ficha
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {role !== "master" && rows.some((r) => !r.sheet) && (
          <p className="text-xs text-muted-foreground mt-2">Das fichas dos outros jogadores você vê só o resumo; o mestre vê a ficha completa.</p>
        )}
      </section>

      <Sheet open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <SheetContent className="w-full sm:max-w-2xl overflow-y-auto bg-background">
          {open && (
            <>
              <SheetHeader className="mb-4 text-left">
                <SheetTitle className="font-cinzel text-xl">{open.sheet.name || "Sem nome"}</SheetTitle>
                <SheetDescription>
                  {characterLine(open.summary)} · de {open.display_name || "alguém"} · só leitura
                </SheetDescription>
                {open.is_mine && (
                  <Link to={`/character/${open.character_id}`} className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /> Abrir para editar
                  </Link>
                )}
              </SheetHeader>
              <CharacterSheetBody character={open.sheet} />
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
