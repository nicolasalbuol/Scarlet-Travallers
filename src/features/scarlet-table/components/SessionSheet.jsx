import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Brain, Dices, ExternalLink, Heart, ScrollText, Shield, Sparkles, Zap } from "lucide-react";
import { base44 } from "@/api/base44Client";
import DiceRollModal from "@/components/dice/DiceRollModal";
import { memberOf } from "@/lib/campaigns";
import { ATTRIBUTE_NAMES, ATTRIBUTE_ORDER } from "@/lib/builderData";

const vitals = [
  { key: "pv", icon: Heart, color: "text-rose-600 dark:text-rose-400" },
  { key: "pe", icon: Zap, color: "text-sky-600 dark:text-sky-400" },
  { key: "ps", icon: Brain, color: "text-violet-600 dark:text-violet-400" },
];

function CharacterSummary({ character }) {
  const [roll, setRoll] = useState(null);
  const attributes = character.attributes || {};
  const skills = Array.isArray(character.skills) ? character.skills : [];
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        {character.lore_image ? (
          <img src={character.lore_image} alt="" className="size-14 rounded-xl object-cover ring-1 ring-primary/50" />
        ) : (
          <div className="grid size-14 shrink-0 place-items-center rounded-xl bg-primary/15 text-accent font-cinzel text-2xl">
            {character.name?.slice(0, 1)}
          </div>
        )}
        <div className="min-w-0">
          <h2 className="font-cinzel text-lg font-bold break-words">{character.name}</h2>
          <p className="text-xs text-muted-foreground break-words">
            {[character.race, character.char_class, character.level && `Nível ${character.level}`].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>
      <div className="space-y-3">
        {vitals.map(({ key, icon: Icon, color }) => {
          const { current, total, temp } = character[key] || {};
          const percent = total > 0 ? Math.min(100, Math.max(0, 100 * (current || 0) / total)) : 0;
          return (
            <div key={key}>
              <div className="flex items-center gap-1.5 mb-1.5 text-xs font-semibold tabular-nums">
                <Icon className={`size-3.5 ${color}`} aria-hidden="true" />
                {key.toUpperCase()}
                <span className="ml-auto">{current ?? "—"} / {total ?? "—"}{temp > 0 && ` (+${temp})`}</span>
              </div>
              <div className="bg-muted rounded-full overflow-hidden">
                <div className={`h-1.5 rounded-full bg-current ${color}`} style={{ width: `${percent}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-1"><Shield className="size-4 text-accent" /> CA física <b>{character.ca_physical ?? "—"}</b></span>
        <span className="flex items-center gap-1"><Sparkles className="size-4 text-accent" /> CA mágica <b>{character.ca_magical ?? "—"}</b></span>
      </div>
      <section>
        <h3 className="text-sm flex gap-2 items-center font-cinzel font-semibold mb-2"><Dices className="size-4 text-accent" /> Atributos</h3>
        <div className="grid grid-cols-3 gap-1.5">
          {ATTRIBUTE_ORDER.map((key) => (
            <button key={key} type="button" aria-label={`Rolar ${ATTRIBUTE_NAMES[key]}`}
              className="rounded-lg border bg-background/50 py-1.5 text-center hover:bg-primary/10 hover:border-primary"
              onClick={() => setRoll({ label: ATTRIBUTE_NAMES[key], attributeValue: attributes[key] || 0 })}>
              <span className="block text-[10px] font-medium tracking-widest text-muted-foreground">{key}</span>
              <span className="font-cinzel text-lg font-bold">{attributes[key] ?? 0}</span>
            </button>
          ))}
        </div>
      </section>
      {skills.length > 0 && (
        <details className="group" open>
          <summary className="cursor-pointer font-cinzel text-sm font-semibold">Perícias</summary>
          <div className="mt-1 divide-y divide-border/60">
            {skills.map((skill, index) => (
              <button key={index} type="button" className="flex items-center gap-2 text-xs w-full text-left py-2 hover:text-accent"
                onClick={() => setRoll({ label: `${skill.name} (${skill.attribute})`, attributeValue: attributes[skill.attribute] || 0,
                  training: skill.training, bonus: skill.bonus })}>
                <Dices className="size-3.5 shrink-0 text-primary" />
                <span className="flex-1 break-words min-w-0">{skill.name}</span>
                <span className="text-muted-foreground">{skill.attribute}</span>
                <span>{Number(skill.training || 0) + Number(skill.bonus || 0)}</span>
              </button>
            ))}
          </div>
        </details>
      )}
      {roll && <DiceRollModal {...roll} open onClose={() => setRoll(null)} />}
    </div>
  );
}

export default function SessionSheet({ campaign, user, master }) {
  const mine = memberOf(campaign, user);
  const [choice, setChoice] = useState("");
  const linked = (master ? campaign.members || [] : [mine]).filter((member) => member?.character_id);
  const selected = linked.find((member) => member.character_id === choice)
    || linked.find((member) => member === mine) || linked[0];
  const id = selected?.character_id;
  const sheet = useQuery({
    queryKey: ["session-sheet", user.id, campaign.id, id],
    queryFn: () => base44.entities.Character.get(id),
    enabled: !!id,
    refetchOnWindowFocus: true,
    refetchInterval: 30000,
    gcTime: 0,
  });
  if (!id) {
    return (
      <div className="text-sm space-y-3 leading-relaxed">
        <ScrollText className="size-8 text-primary" />
        <p>{master ? "A campanha ainda não tem fichas vinculadas." : "Vincule sua ficha na campanha para consultar os atributos e rolar os dados aqui."}</p>
        <Link className="inline-flex gap-1 items-center text-accent underline" to={`/campaigns/${campaign.id}`} target="_blank" rel="noopener noreferrer">
          Abrir campanha <ExternalLink className="size-3.5" />
        </Link>
      </div>
    );
  }
  const character = sheet.data;
  const ownerMatches = character?.created_by && character.created_by.toLowerCase() === selected.user_email?.toLowerCase();
  return (
    <div className="space-y-4">
      {master && (
        <select aria-label="Ficha do participante" className="w-full rounded-lg bg-muted px-2 py-2 text-sm border"
          value={id} onChange={(event) => setChoice(event.target.value)}>
          {linked.map((member) => (
            <option key={member.character_id} value={member.character_id}>{member.character_name || member.user_name || "Ficha"}</option>
          ))}
        </select>
      )}
      {sheet.isLoading ? <p className="text-sm text-muted-foreground">Carregando ficha…</p>
        : sheet.isError || !ownerMatches ? (
          <div className="text-sm">
            <p role="alert">Não foi possível abrir a ficha vinculada.</p>
            <button type="button" className="mt-2 text-accent underline" onClick={() => sheet.refetch()}>Tentar de novo</button>
          </div>
        ) : (
          <>
            <Link to={`/character/${id}`} target="_blank" rel="noopener noreferrer"
              className="flex items-center justify-between gap-1 text-xs text-accent hover:underline">
              Abrir ficha completa <ExternalLink className="size-3.5" />
            </Link>
            <CharacterSummary key={id} character={character} />
          </>
        )}
    </div>
  );
}
