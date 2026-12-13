// Validazione comune di registrazione e modifica di un passaggio del giro.
export const MAX_BASE64_CHARS = 14 * 1024 * 1024;

export function leggiPassaggio(body: Record<string, unknown> | null) {
  if (!body || typeof body.saldo !== "boolean") return { errore: "Payload non valido" } as const;
  const testo = typeof body.testo === "string" ? body.testo.trim() : "";
  const manca = typeof body.manca === "string" ? body.manca.trim() : "";
  const previsto = typeof body.previsto === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.previsto) ? body.previsto : null;
  if (!testo || (!body.saldo && !manca)) {
    return { errore: body.saldo ? "Scrivi cosa è passato" : "Scrivi cosa è passato e cosa manca" } as const;
  }
  const foto: unknown[] = Array.isArray(body.foto_base64) ? body.foto_base64 : [];
  if (foto.some((f) => typeof f !== "string" || f.length > MAX_BASE64_CHARS)) {
    return { errore: "Foto troppo grande (max 10 MB)" } as const;
  }
  return { dati: { saldo: body.saldo, testo, manca, previsto }, foto: foto as string[] } as const;
}
