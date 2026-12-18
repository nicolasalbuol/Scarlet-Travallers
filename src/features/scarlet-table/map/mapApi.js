import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/api/supabase";
import { base44 } from "@/api/base44Client";
import { TableApiError } from "../api";

const emptyMap = { revision: 0, image_url: "", tokens: {} };

async function readMap(sessionId, signal) {
  const { data, error } = await supabase.from("table_maps").select("*")
    .eq("session_id", sessionId).abortSignal(signal).maybeSingle();
  if (error) throw new TableApiError(error);
  return data || emptyMap;
}

async function saveAction(sessionId, { file, ...args }) {
  if (file) {
    if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type) || !/\.(png|jpe?g|webp|avif)$/i.test(file.name)) {
      throw new Error("Envie uma imagem PNG, JPG, WebP ou AVIF.");
    }
    if (file.size > 12 * 1024 * 1024) throw new Error("O arquivo deve ter até 12 MB.");
    const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
    args.p_image = file_url;
  }
  const { data, error } = await supabase.rpc("table_map_action", { p_session: sessionId, ...args });
  if (error) throw new TableApiError(error);
  return data;
}

export function useTableMap(sessionId, userId, ended) {
  const client = useQueryClient();
  const queryKey = ["table-map", sessionId, userId];
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => readMap(sessionId, signal),
    retry: false,
    refetchInterval: ended ? false : 15000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (ended) return;
    const channel = supabase.channel(`table-map-${sessionId}`)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "table_maps", filter: `session_id=eq.${sessionId}`,
      }, () => client.invalidateQueries({ queryKey: ["table-map", sessionId, userId] }))
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [sessionId, userId, ended, client]);

  const action = useMutation({
    mutationFn: (args) => saveAction(sessionId, args),
    onSuccess: async (map) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, (prev) => prev?.revision > map.revision ? prev : map);
      // Uma atualização concorrente pode chegar enquanto a resposta da RPC está a caminho.
      client.invalidateQueries({ queryKey });
    },
    onError: (error) => {
      toast.error(error.message);
      client.invalidateQueries({ queryKey });
    },
  });

  return { query, action };
}
