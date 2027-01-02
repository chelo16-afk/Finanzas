import "server-only";
import { createClient } from "@supabase/supabase-js";
import { requireEnv, supabaseUrl } from "../env";

/** Cliente con la llave secreta: salta RLS. Úsalo solo para el registro de consumo. */
export const createAdminClient = () =>
  createClient(supabaseUrl(), requireEnv("SUPABASE_SECRET_KEY"), { auth: { persistSession: false } });
