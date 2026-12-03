import React, { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createSession, updateSession } from "@/features/scarlet-table/api";
import { isoToLocalInput, localInputToIso } from "@/features/scarlet-table/lib";

/** Criar (sem `session`) ou editar uma sessão. Só aparece para o mestre; o banco confere de novo. */
export default function SessionFormDialog({ open, onOpenChange, campaignId, session, onSaved }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [when, setWhen] = useState("");

  // Preenche só ao abrir, para não apagar o que a pessoa está digitando.
  useEffect(() => {
    if (open) {
      setTitle(session?.title || "");
      setDescription(session?.description || "");
      setWhen(isoToLocalInput(session?.scheduled_at));
    }
  }, [open, session?.id]);

  const mutation = useMutation({
    mutationFn: () => {
      const data = { title: title.trim(), description: description.trim(), scheduledAt: localInputToIso(when) };
      return session
        ? updateSession(session.id, { ...data, journal: session.journal })
        : createSession({ campaignId, ...data });
    },
    onSuccess: (id) => {
      toast.success(session ? "Sessão salva" : "Sessão criada");
      onSaved?.(session ? session.id : id);
      onOpenChange(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const canSave = !!title.trim() && !mutation.isPending;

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
            <DialogTitle className="font-cinzel">{session ? "Editar sessão" : "Nova sessão"}</DialogTitle>
            <DialogDescription>Os jogadores da campanha veem a sessão e podem confirmar presença.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="st-session-title">Nome da sessão</Label>
            <Input id="st-session-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required autoFocus className="bg-background" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="st-session-when">Data e horário (opcional)</Label>
            <Input id="st-session-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="bg-background" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="st-session-description">Descrição (opcional)</Label>
            <Textarea id="st-session-description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} rows={3} className="bg-background" />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!canSave} className="bg-primary hover:bg-primary/90 text-primary-foreground">
              {mutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />}
              {session ? "Salvar" : "Criar sessão"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
