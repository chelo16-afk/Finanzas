const num = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? n : fallback;
};

export function serverCaps(env: Record<string, string | undefined> = process.env) {
  return {
    dailyUsd: num(env.MAX_DAILY_USD, 3),
    monthlyUsd: num(env.MAX_MONTHLY_USD, 30),
    maxOutputTokens: num(env.MAX_OUTPUT_TOKENS, 4000),
    perMinute: num(env.MAX_REQUESTS_PER_MINUTE, 20),
    maxCompare: 4,
  };
}

/** El usuario puede bajar su límite, nunca subirlo por encima del tope del servidor. */
export const effectiveLimit = (userValue: number | string | null | undefined, cap: number) =>
  userValue === null || userValue === undefined ? cap : Math.min(Number(userValue), cap);

export const LIMIT_MESSAGES: Record<string, string> = {
  LIMIT_RATE: "Demasiadas solicitudes seguidas. Espera un minuto.",
  LIMIT_DAILY: "Alcanzaste el límite de gasto diario. Ajusta el límite en Configuración o espera a mañana.",
  LIMIT_MONTHLY: "Alcanzaste el límite de gasto mensual.",
};
