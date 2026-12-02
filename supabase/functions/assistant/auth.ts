// Utilitários das Edge Functions da Central: CORS restrito ao site e sessão com 2FA obrigatória.
import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";

export const ALLOWED_ORIGINS = ["https://gabriellimakuiawinski-alt.github.io", "http://localhost:8080", "http://127.0.0.1:8080", "capacitor://localhost", "https://localhost", "http://tauri.localhost", "tauri://localhost"];
export function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return { "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(o) ? o : ALLOWED_ORIGINS[0], "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
}
export const json = (req: Request, status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

// Cliente com a sessão do usuário (a RLS do banco continua valendo). Devolve uma Response em caso de erro.
export async function userClient(req: Request): Promise<{ sb: SupabaseClient; userId: string } | Response> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || token.split(".").length !== 3) return json(req, 401, { error: "Faça login na Central." });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: u, error } = await sb.auth.getUser(token);
  if (error || !u?.user) return json(req, 401, { error: "Sessão inválida. Entre de novo na Central." });
  try {
    const claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (claims.aal !== "aal2") return json(req, 403, { error: "É preciso confirmar o código de 2 fatores." });
  } catch { return json(req, 401, { error: "Sessão inválida." }); }
  return { sb, userId: u.user.id };
}

// Cliente de serviço (ignora RLS). Só para o agendador (central-cron), que confere um segredo próprio.
export function serviceClient(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
}
