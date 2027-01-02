import type { Approval, IntegrationAction } from "./types";

const canonical = (v: unknown): string =>
  JSON.stringify(v, (_k, val) =>
    val && typeof val === "object" && !Array.isArray(val)
      ? Object.fromEntries(Object.entries(val).sort(([a], [b]) => a.localeCompare(b)))
      : val,
  );

/**
 * Único punto por el que se debe ejecutar una acción externa.
 * Una escritura solo corre si la aprobación corresponde exactamente a esa acción y ese contenido.
 * Al implementar la primera integración, marcar además la solicitud como "executed" de forma atómica.
 */
export async function executeAction<P>(action: IntegrationAction<P>, payload: P, approval?: Approval) {
  if (action.effect !== "read") {
    const ok =
      approval?.status === "approved" &&
      approval.integration === action.integration &&
      approval.action === action.name &&
      canonical(approval.payload) === canonical(payload);
    if (!ok) throw new Error("Acción externa bloqueada: requiere aprobación humana explícita.");
  }
  return action.run(payload);
}
