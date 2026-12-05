"use client";

import { useEffect, useRef, useState } from "react";
import type QrScanner from "qr-scanner";

// Fotocamera posteriore con lettura QR continua. Resta accesa finché il componente è montato:
// è chi la usa a decidere quando ignorare le letture, così si riparte senza attese.
export default function FotocameraQr({
  onLettura, inPausa, onCercaAMano,
}: {
  onLettura: (testo: string) => void;
  inPausa: boolean;
  onCercaAMano: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerRef = useRef<QrScanner | null>(null);
  const onLetturaRef = useRef(onLettura);
  const [tentativo, setTentativo] = useState(0);
  const [errore, setErrore] = useState(false);
  const [haTorcia, setHaTorcia] = useState(false);
  const [torcia, setTorcia] = useState(false);

  useEffect(() => { onLetturaRef.current = onLettura; });

  useEffect(() => {
    let annullato = false;
    let scanner: QrScanner | null = null;
    (async () => {
      try {
        const { default: Scanner } = await import("qr-scanner");
        if (annullato || !videoRef.current) return;
        scanner = new Scanner(videoRef.current, (r) => onLetturaRef.current(r.data), {
          preferredCamera: "environment",
          maxScansPerSecond: 8,
          returnDetailedScanResult: true,
        });
        scannerRef.current = scanner;
        await scanner.start();
        const flash = await scanner.hasFlash();
        if (!annullato) setHaTorcia(flash);
      } catch (e) {
        console.error("[FotocameraQr]", e);
        if (!annullato) setErrore(true);
      }
    })();
    return () => {
      annullato = true;
      scanner?.destroy();
      scannerRef.current = null;
    };
  }, [tentativo]);

  async function cambiaTorcia() {
    const s = scannerRef.current;
    if (!s) return;
    await s.toggleFlash();
    setTorcia(s.isFlashOn());
  }

  if (errore) {
    return (
      <div className="rounded-2xl border p-4 space-y-3 self-start" style={{ background: "#FEF2F2", borderColor: "#FCA5A5" }}>
        <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "#991B1B" }}>Fotocamera non disponibile</p>
        <p className="text-sm">Consenti l&apos;uso della fotocamera nelle impostazioni del sito nel browser, poi riprova.</p>
        <button type="button" onClick={() => { setErrore(false); setTentativo((n) => n + 1); }}
          className="w-full py-3 rounded-xl text-sm font-bold text-white" style={{ background: "#92400E" }}>
          Riprova
        </button>
        <button type="button" onClick={onCercaAMano} className="w-full text-sm underline" style={{ color: "var(--color-primary-dark)" }}>
          Cerca a mano
        </button>
      </div>
    );
  }

  // Su smartphone (una colonna) la fotocamera si riduce a una striscia mentre si digita.
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-black md:h-[600px] ${inPausa ? "h-20" : "h-[45vh]"}`}>
      <video ref={videoRef} muted playsInline className="h-full w-full object-cover" style={{ opacity: inPausa ? 0.35 : 1 }} />
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        {!inPausa && <div className="aspect-square h-3/5 max-h-60 rounded-2xl border-[3px]" style={{ borderColor: "var(--color-primary)" }} />}
      </div>
      <p className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-sm text-white drop-shadow">
        {inPausa ? "Conferma o annulla per leggere la prossima" : "Inquadra il QR dell'etichetta"}
      </p>
      {haTorcia && !inPausa && (
        <button type="button" onClick={cambiaTorcia} className="absolute right-3 top-3 rounded-full bg-white/90 px-4 py-2 text-sm font-semibold">
          {torcia ? "Spegni torcia" : "Torcia"}
        </button>
      )}
    </div>
  );
}
