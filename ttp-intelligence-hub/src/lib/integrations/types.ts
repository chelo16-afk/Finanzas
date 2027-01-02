/**
 * Contrato para integraciones futuras (Notion, Meta Marketing, Google Ads, WooCommerce, Analytics).
 * Ninguna está implementada en la v1.
 */
export type IntegrationId = "notion" | "meta-ads" | "google-ads" | "woocommerce" | "google-analytics";

export type IntegrationAction<P = unknown> = {
  integration: IntegrationId;
  name: string;
  /** "write" modifica algo fuera de la app y exige aprobación humana. */
  effect: "read" | "write";
  run: (payload: P) => Promise<unknown>;
};

export type Approval = { integration: string; action: string; payload: unknown; status: string };
