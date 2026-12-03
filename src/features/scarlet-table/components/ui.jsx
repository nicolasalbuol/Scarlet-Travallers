import React from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import Sigil from "@/components/fx/Sigil";
import ScrambleText from "@/components/fx/ScrambleText";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ANSWER_LABELS, STATUS_LABELS } from "@/features/scarlet-table/lib";

/** Cabeçalho das telas da mesa: o selo do Scarlet e o título que se decifra. */
export function TableHeader({ title, subtitle, back, actions }) {
  return (
    <header className="mb-6">
      {back && (
        <Link to={back.to} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary mb-3">
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Sigil size={52} draw={false} className="shrink-0" />
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="font-cinzel text-2xl font-bold text-foreground break-words">
            <ScrambleText text={title} />
          </h1>
          {subtitle && <p className="font-display italic text-muted-foreground -mt-0.5">{subtitle}</p>}
        </div>
        {actions && <div className="flex gap-2 shrink-0 w-full sm:w-auto [&>*]:w-full sm:[&>*]:w-auto">{actions}</div>}
      </div>
    </header>
  );
}

const STATUS_STYLES = {
  scheduled: "bg-muted text-muted-foreground",
  active: "bg-primary/20 text-primary",
  paused: "bg-amber-500/15 text-amber-400",
  ended: "bg-muted text-muted-foreground/70",
};

export function StatusBadge({ status }) {
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${STATUS_STYLES[status] || ""}`}>
      {status === "active" && <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" aria-hidden="true" />}
      {STATUS_LABELS[status] || status}
    </span>
  );
}

/** "Vou / Talvez / Não vou": a resposta atual fica marcada. */
export function AttendanceButtons({ value, onAnswer, disabled }) {
  return (
    <div role="group" aria-label="Sua presença" className="inline-flex rounded-lg border border-border overflow-hidden">
      {Object.entries(ANSWER_LABELS).map(([answer, label]) => (
        <button
          key={answer}
          type="button"
          aria-pressed={value === answer}
          disabled={disabled}
          onClick={() => onAnswer(answer)}
          className={`px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
            value === answer ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Pede confirmação antes de uma ação sem volta. `children` é o botão que abre. */
export function ConfirmAction({ children, title, description, confirmLabel, onConfirm, destructive = false }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent className="bg-card border-border">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-cinzel">{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className={destructive ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : undefined}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Erro ao carregar: diz se falta a atualização do banco ou oferece tentar de novo. */
export function LoadError({ error, onRetry }) {
  return (
    <div role="alert" className="bg-card border border-border rounded-xl p-6 text-center">
      <AlertTriangle className="w-10 h-10 mx-auto mb-3 text-primary/70" aria-hidden="true" />
      <p className="font-cinzel font-semibold text-foreground">
        {error?.notInstalled ? "A Mesa ainda não foi ativada" : "Não foi possível carregar a Mesa"}
      </p>
      <p className="text-sm text-muted-foreground mt-1">
        {error?.notInstalled
          ? "O banco de dados ainda não tem as tabelas da Mesa. Um administrador precisa aplicar a atualização do banco."
          : "Confira sua conexão e tente de novo."}
      </p>
      {!error?.notInstalled && onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-3">
          Tentar de novo
        </Button>
      )}
    </div>
  );
}
