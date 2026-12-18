import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export default function MapDialog({ mode, campaign, map, position, action, onClose, onSelected }) {
  const [character, setCharacter] = useState("");
  const [label, setLabel] = useState("");
  const [file, setFile] = useState(null);
  const [token] = useState(() => crypto.randomUUID());
  const image = mode === "image";
  const used = new Set(Object.values(map.tokens).map((piece) => piece.character_id));
  const available = (campaign.members || []).filter((member) => member.character_id && !used.has(member.character_id));
  const enabled = image ? !!file : !!(character || label.trim());

  function save(args) {
    action.mutate(args, {
      onSuccess: () => {
        if (!image) onSelected(token);
        onClose();
      },
    });
  }

  function submit(event) {
    event.preventDefault();
    if (action.isPending || !enabled) return;
    if (image) {
      save({ p_action: "image", file, p_version: map.revision });
    } else {
      save({
        p_action: "add", p_token: token, p_character: character || null,
        p_label: label.trim(), p_x: position.x, p_y: position.y,
      });
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !action.isPending && onClose()}>
      <DialogContent className="bg-card">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="font-cinzel">{image ? "Alterar mapa" : "Adicionar peça"}</DialogTitle>
            <DialogDescription>
              {image
                ? "A imagem de fundo será compartilhada com a mesa e ficará acessível pelo link público. As peças mantêm suas posições."
                : "Escolha uma ficha vinculada à campanha ou dê um nome ao marcador. Arraste a peça para posicioná-la."}
            </DialogDescription>
          </DialogHeader>
          {image ? (
            <div className="space-y-2">
              <Label htmlFor="map-file">Imagem do mapa</Label>
              <Input id="map-file" type="file" accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={(event) => setFile(event.target.files[0])} disabled={action.isPending} />
              <p className="text-xs text-muted-foreground">JPG, PNG, WebP ou AVIF de até 12 MB. Proporção recomendada de 4∶3.</p>
              {map.image_url && (
                <Button type="button" variant="outline" disabled={action.isPending}
                  onClick={() => save({ p_action: "image", p_image: "", p_version: map.revision })}>
                  Restaurar mapa inicial
                </Button>
              )}
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor="map-character">Peça</Label>
                <select id="map-character" className="w-full rounded-md bg-background border p-2 text-sm"
                  value={character} onChange={(event) => setCharacter(event.target.value)}>
                  <option value="">Marcador</option>
                  {available.map((member) => (
                    <option value={member.character_id} key={member.character_id}>
                      {member.character_name || "Personagem"}{member.user_name && ` · ${member.user_name}`}
                    </option>
                  ))}
                </select>
              </div>
              {!character && (
                <div className="space-y-2">
                  <Label htmlFor="map-label">Nome do marcador</Label>
                  <Input id="map-label" value={label} onChange={(event) => setLabel(event.target.value)}
                    maxLength={40} placeholder="Ex. Guardião" autoFocus required />
                </div>
              )}
            </>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={action.isPending}>Cancelar</Button>
            <Button type="submit" disabled={action.isPending || !enabled}>
              {action.isPending ? "Salvando…" : image ? "Aplicar imagem" : "Adicionar ao mapa"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
