import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Hash, Lock, MessageCircle, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { campaignPeople, createChannel, directChannel, listChannels, watchChannels } from "@/features/scarlet-table/api";
import ChatPanel from "@/features/scarlet-table/components/ChatPanel";
import { LoadError } from "@/features/scarlet-table/components/ui";

const recipient = (channel, userId) => channel.direct_a === userId ? channel.direct_b : channel.direct_a;

// O código fica no início para continuar visível se a tela cortar um nome longo.
function distinguishNames(people) {
  const normalize = (name) => name.normalize("NFKC").trim().toLocaleLowerCase("pt-BR");
  const groups = new Map();
  for (const person of people) {
    const name = normalize(person.display_name);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(person.user_id);
  }
  return people.map((person) => {
    const ids = groups.get(normalize(person.display_name));
    if (ids.length === 1) return person;
    let length = 6;
    while (ids.some((id) => id !== person.user_id && id.endsWith(person.user_id.slice(-length)))) length++;
    return { ...person, display_name: `#${person.user_id.slice(-length)} · ${person.display_name}` };
  });
}

function ActivityDot() {
  return <span className="h-2 w-2 shrink-0 rounded-full bg-primary"><span className="sr-only">Novas mensagens</span></span>;
}

export default function ChannelsArea({ campaignId, userId, master, compact = false }) {
  return <ChannelList key={`${campaignId}:${userId}`} {...{ campaignId, userId, master, compact }} />;
}

function ChannelList({ campaignId, userId, master, compact }) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState(null);
  const [creating, setCreating] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [seen, setSeen] = useState(null);
  const channelsQuery = useQuery({
    queryKey: ["table-channels", campaignId, userId],
    queryFn: () => listChannels(campaignId),
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const channels = channelsQuery.data || [];
  const general = channels.find((channel) => channel.kind === "public");
  const current = channels.find((channel) => channel.id === selected) || general;
  const groups = channels.filter((channel) => channel.kind === "private");
  const direct = channels.filter((channel) => channel.kind === "direct");
  const people = useQuery({
    queryKey: ["table-people", campaignId, userId],
    queryFn: () => campaignPeople(campaignId),
    select: distinguishNames,
    enabled: choosing || creating || current?.kind === "direct",
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
  });
  const players = (people.data || []).filter((person) => person.user_id !== userId);

  function openPicker(setOpen) {
    void people.refetch();
    setOpen(true);
  }

  useEffect(() => watchChannels(campaignId, () => {
    queryClient.invalidateQueries({ queryKey: ["table-channels", campaignId, userId] });
  }), [campaignId, userId, queryClient]);

  useEffect(() => {
    if (!current) return;
    setSeen((prev) => {
      if (!prev) return Object.fromEntries(channels.map((c) => [c.id, c.last_message_at]));
      if (prev[current.id] === current.last_message_at) return prev;
      return { ...prev, [current.id]: current.last_message_at };
    });
  }, [channels, current]);

  const selectChannel = (id) => {
    setSelected(id);
    setChoosing(false);
  };

  const openCreated = async (id) => {
    const result = await channelsQuery.refetch();
    if (!result.data?.some((channel) => channel.id === id)) {
      toast.error("Não foi possível abrir a conversa. Tente de novo.");
      return;
    }
    selectChannel(id);
  };

  const directMutation = useMutation({
    mutationFn: (id) => directChannel(campaignId, id),
    onSuccess: openCreated,
    onError: (error) => toast.error(error.message),
  });

  if (channelsQuery.isLoading) return <p className="text-sm text-muted-foreground">Carregando canais…</p>;
  if (channelsQuery.isError) return <LoadError error={channelsQuery.error} onRetry={() => channelsQuery.refetch()} />;
  if (!current) return null;
  const unread = (channel) => channel?.last_message_at && seen && seen[channel.id] !== channel.last_message_at;
  const isPrivate = current.kind !== "public";
  const isDirect = current.kind === "direct";
  const peer = isDirect && players.find((person) => person.user_id === recipient(current, userId));
  const label = peer?.display_name || current.name;
  const tabClass = (active) => `flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-sm font-medium transition-colors ${active ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`;

  function groupButton(channel) {
    return (
      <button
        key={channel.id}
        type="button"
        aria-current={channel.id === current.id ? "true" : undefined}
        onClick={() => selectChannel(channel.id)}
        className="flex min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-muted aria-[current=true]:text-primary"
      >
        <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{channel.name}</span>
        {unread(channel) && <ActivityDot />}
      </button>
    );
  }

  return (
    <div className={compact ? "flex h-full min-h-0 min-w-0 flex-col gap-2" : "grid min-w-0 gap-3 md:grid-cols-[13rem_minmax(0,1fr)]"}>
      <nav aria-label="Canais" className="min-w-0 shrink-0">
        <div className="flex items-center gap-1 rounded-xl border border-border bg-card p-1">
          <button type="button" aria-pressed={!isPrivate} className={tabClass(!isPrivate)} onClick={() => selectChannel(general.id)}>
            <Hash className="h-4 w-4" aria-hidden="true" /> Público
            {unread(general) && <ActivityDot />}
          </button>
          <button type="button" aria-pressed={isPrivate} aria-haspopup="dialog" className={tabClass(isPrivate)} onClick={() => openPicker(setChoosing)}>
            <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Privado
            {channels.some((c) => c.kind !== "public" && unread(c)) && <ActivityDot />}
          </button>
          {master && compact && (
            <Button size="icon" variant="ghost" aria-label="Canal privado" title="Criar canal privado" className="h-8 w-8 shrink-0" onClick={() => openPicker(setCreating)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
        {!compact && <div className="mt-1 flex max-h-72 flex-col overflow-y-auto">
          {groups.map(groupButton)}
          {master && (
            <Button variant="ghost" size="sm" className="justify-start" onClick={() => openPicker(setCreating)}>
              <Plus className="w-4 h-4 mr-1" aria-hidden="true" /> Canal privado
            </Button>
          )}
        </div>}
      </nav>
      <ChatPanel
        key={current.id}
        channel={current}
        label={label}
        userId={userId}
        master={master && !isDirect}
        readOnly={isDirect && !peer}
        className={compact ? "flex-1" : "h-[32rem]"}
      />
      <Dialog open={choosing} onOpenChange={(open) => !directMutation.isPending && setChoosing(open)}>
        <DialogContent className="max-h-[85dvh] max-w-sm overflow-y-auto border-border bg-card">
          <DialogHeader>
            <DialogTitle className="font-cinzel">Conversas privadas</DialogTitle>
            <DialogDescription>Escolha um participante para conversar a dois.</DialogDescription>
          </DialogHeader>
          <div className="flex min-w-0 flex-col gap-1">
            {people.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
            {people.isError && <LoadError error={people.error} onRetry={() => people.refetch()} />}
            {people.isSuccess && !players.length && <p className="text-sm text-muted-foreground">Aguardando outros participantes.</p>}
            {players.map((person) => {
              const existing = direct.find((c) => recipient(c, userId) === person.user_id);
              return (
                <button
                  key={person.user_id}
                  type="button"
                  aria-label={`Mensagem para ${person.display_name}`}
                  disabled={directMutation.isPending || people.isFetching || people.isError}
                  onClick={() => existing ? selectChannel(existing.id) : directMutation.mutate(person.user_id)}
                  className="flex min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-muted disabled:opacity-60"
                >
                  <MessageCircle className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="truncate">{person.display_name}</span>
                  {person.role === "master" && <span className="text-xs text-muted-foreground">Mestre</span>}
                  {unread(existing) && <ActivityDot />}
                </button>
              );
            })}
          </div>
          {groups.length > 0 && (
            <div className="flex min-w-0 flex-col border-t border-border pt-3">
              <h3 className="mb-1 text-xs font-medium text-muted-foreground">Grupos privados</h3>
              {groups.map(groupButton)}
            </div>
          )}
        </DialogContent>
      </Dialog>
      {master && (
        <NewChannelDialog
          open={creating}
          onOpenChange={setCreating}
          campaignId={campaignId}
          players={players}
          peopleQuery={people}
          onCreated={openCreated}
        />
      )}
    </div>
  );
}

function NewChannelDialog({ open, onOpenChange, campaignId, players, peopleQuery, onCreated }) {
  const [name, setName] = useState("");
  const [members, setMembers] = useState([]);
  const selected = players.filter((p) => members.includes(p.user_id));
  const canCreate = name.trim() && selected.length && peopleQuery.isSuccess && !peopleQuery.isFetching;

  const mutation = useMutation({
    mutationFn: () => createChannel(campaignId, name.trim(), selected.map((p) => p.user_id)),
    onSuccess: (id) => {
      toast.success("Canal criado");
      setName("");
      setMembers([]);
      onCreated(id);
      onOpenChange(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const toggle = (id, on) => setMembers((m) => (on ? [...m, id] : m.filter((x) => x !== id)));

  return (
    <Dialog open={open} onOpenChange={(v) => !mutation.isPending && onOpenChange(v)}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto bg-card border-border">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canCreate && !mutation.isPending) mutation.mutate();
          }}
          className="space-y-4"
        >
          <DialogHeader>
            <DialogTitle className="font-cinzel">Novo canal privado</DialogTitle>
            <DialogDescription>Só você e as pessoas marcadas leem e escrevem neste canal.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="st-channel-name">Nome do canal</Label>
            <Input id="st-channel-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required autoFocus className="bg-background" />
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium mb-1">Quem participa</legend>
            {peopleQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">Carregando…</p>
            ) : peopleQuery.isError ? (
              <LoadError error={peopleQuery.error} onRetry={() => peopleQuery.refetch()} />
            ) : players.length === 0 ? (
              <p className="text-sm text-muted-foreground">Ninguém da campanha tem conta no site ainda.</p>
            ) : (
              players.map((p) => (
                <label key={p.user_id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={members.includes(p.user_id)} onCheckedChange={(v) => toggle(p.user_id, !!v)} />
                  {p.display_name}
                </label>
              ))
            )}
          </fieldset>
          {selected.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Vai receber: você e {selected.map((p) => p.display_name).join(", ")}.
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>Cancelar</Button>
            <Button type="submit" disabled={!canCreate || mutation.isPending} className="bg-primary text-primary-foreground">
              Criar canal
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
