import React, { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Copy, ImageIcon, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { deleteTable, duplicateTable, setArchived, updateTable } from "@/table/api/tables";
import { DESCRIPTION_MAX, NAME_MAX } from "@/table/lib/tables";
import ConfirmAction from "@/table/components/ConfirmAction";

export default function SettingsPanel({ table, canOwn }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: table.name,
    description: table.description,
    coverImage: table.cover_image,
    rpgSystem: table.rpg_system,
  });
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);
  const set =(key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["st-table", table.id] });
    queryClient.invalidateQueries({ queryKey: ["st-events", table.id] });
    queryClient.invalidateQueries({ queryKey: ["st-tables"] });
  };
  const onError = (e) => toast.error(e.message);

  const saveMutation = useMutation({
    mutationFn: () => updateTable(table.id, { ...form, name: form.name.trim() }),
    onSuccess: () => {
      refresh();
      toast.success("Mesa salva");
    },
    onError,
  });
  const archiveMutation = useMutation({
    mutationFn: () => setArchived(table.id, !table.archived_at),
    onSuccess: () => {
      refresh();
      toast.success(table.archived_at ? "Mesa reaberta" : "Mesa arquivada");
    },
    onError,
  });
  const duplicateMutation = useMutation({
    mutationFn: () => duplicateTable(table.id),
    onSuccess: (newId) => {
      queryClient.invalidateQueries({ queryKey: ["st-tables"] });
      toast.success("Cópia criada (sem os participantes)");
      navigate(`/mesas/${newId}`);
    },
    onError,
  });
  const deleteMutation = useMutation({
    mutationFn: () => deleteTable(table.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["st-tables"] });
      toast.success("Mesa excluída");
      navigate("/mesas");
    },
    onError,
  });

  const uploadCover = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
      setForm((f) => ({ ...f, coverImage: file_url }));
      toast.success("Capa enviada. Clique em Salvar para usar.");
    } catch (err) {
      toast.error(err.message || "Não foi possível enviar a imagem");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-8">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (form.name.trim()) saveMutation.mutate();
        }}
        className="bg-card border border-border rounded-xl p-4 space-y-4"
      >
        <div className="space-y-1.5">
          <Label htmlFor="st-set-name">Nome da mesa</Label>
          <Input id="st-set-name" value={form.name} onChange={set("name")} maxLength={NAME_MAX} required className="bg-background" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="st-set-description">Descrição</Label>
          <Textarea id="st-set-description" value={form.description} onChange={set("description")} maxLength={DESCRIPTION_MAX} rows={3} className="bg-background" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="st-set-system">Sistema de RPG</Label>
          <Input id="st-set-system" value={form.rpgSystem} onChange={set("rpgSystem")} maxLength={80} placeholder="Scarlet Travellers" className="bg-background" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="st-set-cover">Capa (link https)</Label>
          <div className="flex gap-2">
            <Input id="st-set-cover" value={form.coverImage} onChange={set("coverImage")} placeholder="https://..." className="bg-background" />
            <Button type="button" variant="outline" disabled={uploading} onClick={() => fileRef.current?.click()} className="shrink-0 whitespace-nowrap">
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Upload className="w-4 h-4" aria-hidden="true" />}
              <span className="sr-only sm:not-sr-only sm:ml-2">Enviar imagem</span>
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
              onChange={uploadCover}
            />
          </div>
          {form.coverImage ? (
            <img src={form.coverImage} alt="Prévia da capa" className="h-24 rounded-lg object-cover border border-border" />
          ) : (
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <ImageIcon className="w-3 h-3" aria-hidden="true" /> Sem capa. A capa fica visível para quem tem o link da imagem.
            </p>
          )}
        </div>
        <Button type="submit" disabled={saveMutation.isPending || !form.name.trim()} className="bg-primary hover:bg-primary/90 text-primary-foreground">
          {saveMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />}
          Salvar
        </Button>
      </form>

      <section aria-labelledby="st-set-actions" className="space-y-3">
        <h3 id="st-set-actions" className="text-sm font-semibold text-foreground">Ações da mesa</h3>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => archiveMutation.mutate()} disabled={archiveMutation.isPending}>
            {table.archived_at ? (
              <><ArchiveRestore className="w-4 h-4 mr-2" aria-hidden="true" /> Reabrir mesa</>
            ) : (
              <><Archive className="w-4 h-4 mr-2" aria-hidden="true" /> Arquivar mesa</>
            )}
          </Button>
          {canOwn && (
            <Button variant="outline" onClick={() => duplicateMutation.mutate()} disabled={duplicateMutation.isPending}>
              <Copy className="w-4 h-4 mr-2" aria-hidden="true" /> Duplicar
            </Button>
          )}
          {canOwn && (
            <ConfirmAction
              title="Excluir a mesa de vez?"
              description={`"${table.name}" será apagada com participantes, convites e histórico. Isso não tem volta. A campanha e as fichas não são afetadas.`}
              confirmLabel="Excluir de vez"
              destructive
              onConfirm={() => deleteMutation.mutate()}
            >
              <Button variant="outline" className="text-destructive border-destructive/40" disabled={deleteMutation.isPending}>
                <Trash2 className="w-4 h-4 mr-2" aria-hidden="true" /> Excluir
              </Button>
            </ConfirmAction>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Arquivar esconde a mesa das ativas e encerra a sessão, mas guarda tudo. {canOwn ? "Duplicar cria uma cópia sem os participantes." : "Só o dono da mesa pode duplicá-la ou excluí-la."}
        </p>
      </section>
    </div>
  );
}
