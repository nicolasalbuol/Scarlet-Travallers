import React, { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createTable } from "@/table/api/tables";
import { DESCRIPTION_MAX, NAME_MAX } from "@/table/lib/tables";

/** Criar mesa numa campanha em que a pessoa é mestre. `campaigns` já vem filtrado. */
export default function CreateTableDialog({ open, onOpenChange, campaigns, defaultCampaignId, onCreated }) {
  const [campaignId, setCampaignId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  // Limpa o formulário só ao abrir (não a cada nova renderização da página).
  useEffect(() => {
    if (open) {
      setCampaignId(defaultCampaignId || campaigns[0]?.id || "");
      setName("");
      setDescription("");
    }
  }, [open, defaultCampaignId]);

  const mutation = useMutation({
    mutationFn: () => createTable({ campaignId, name: name.trim(), description: description.trim() }),
    onSuccess: () => {
      toast.success("Mesa criada! Você é o mestre dela.");
      onCreated?.();
      onOpenChange(false);
    },
    onError: (e) => toast.error(e.message || "Não foi possível criar a mesa"),
  });

  const canSave = !!campaignId && !!name.trim() && !mutation.isPending;

  return (
    <Dialog open={open} onOpenChange={(v) => !mutation.isPending && onOpenChange(v)}>
      <DialogContent className="bg-card border-border">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canSave) mutation.mutate();
          }}
          className="space-y-4"
        >
          <DialogHeader>
            <DialogTitle className="font-cinzel">Nova mesa</DialogTitle>
            <DialogDescription>
              A mesa fica dentro de uma campanha. Os jogadores da campanha entram por convite.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <Label htmlFor="st-table-campaign">Campanha</Label>
            <Select value={campaignId} onValueChange={setCampaignId}>
              <SelectTrigger id="st-table-campaign" className="bg-background">
                <SelectValue placeholder="Escolha a campanha" />
              </SelectTrigger>
              <SelectContent>
                {campaigns.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.title || "Campanha sem nome"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="st-table-name">Nome da mesa</Label>
            <Input
              id="st-table-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={NAME_MAX}
              placeholder="Ex.: Mesa de sexta"
              className="bg-background"
              autoFocus
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="st-table-description">Descrição (opcional)</Label>
            <Textarea
              id="st-table-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={DESCRIPTION_MAX}
              rows={3}
              className="bg-background"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!canSave} className="bg-primary hover:bg-primary/90 text-primary-foreground">
              {mutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />}
              Criar mesa
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
