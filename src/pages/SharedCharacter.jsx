import React from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import CharacterSheetBody from "@/components/sheet/CharacterSheetBody";

export default function SharedCharacter() {
  const token = window.location.pathname.split("/shared/")[1];

  const { data: character, isLoading } = useQuery({
    queryKey: ["shared-character", token],
    queryFn: async () => {
      const results = await base44.entities.Character.filter({ share_token: token });
      return results[0] || null;
    },
    enabled: !!token,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="w-full max-w-2xl p-4 space-y-4">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  if (!character) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center text-center p-8">
        <div>
          <p className="text-2xl font-cinzel text-muted-foreground mb-2">Ficha não encontrada</p>
          <p className="text-sm text-muted-foreground">Este link pode ter sido desativado ou é inválido.</p>
        </div>
      </div>
    );
  }


  return (
    <div className="min-h-screen bg-background p-4 lg:p-8 max-w-3xl mx-auto">
      {/* Header */}
      <div className="text-center mb-6">
        <img
          src="https://media.base44.com/images/public/user_69fca651120099459e840753/01436fc46_WhatsAppImage2026-05-05at183524.jpeg"
          alt="Scarlet Travellers"
          className="w-10 h-10 rounded-lg object-cover mx-auto mb-3 opacity-60"
        />
        <h1 className="font-cinzel text-2xl font-bold text-foreground">{character.name}</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {character.race} • {character.char_class} • Nível {character.level}
        </p>
        {character.origin && (
          <Badge variant="outline" className="mt-2 border-primary/30 text-primary">{character.origin}</Badge>
        )}
      </div>

      <CharacterSheetBody character={character} />

      <div className="text-center mt-12 pb-8 text-xs text-muted-foreground/40">
        Scarlet Travellers • Apenas visualização
      </div>
    </div>
  );
}