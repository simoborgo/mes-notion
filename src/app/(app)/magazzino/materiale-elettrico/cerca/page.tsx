import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, MAGAZZINO_MATERIALE_ELETTRICO_ROLES } from "@/lib/auth";
import { getMaterialeElettrico } from "@/lib/materialeElettricoRepository";
import CercaArticoloElettricoForm from "@/components/CercaArticoloElettricoForm";

export const dynamic = "force-dynamic";

export default async function CercaArticoloElettricoPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!MAGAZZINO_MATERIALE_ELETTRICO_ROLES.includes(session.role)) redirect("/");

  const articoli = await getMaterialeElettrico({ soloAttivi: true });

  return (
    <div className="max-w-md mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>Cerca articolo</h1>
        <p className="text-sm mt-1" style={{ color: "var(--color-grey-mid)" }}>
          Senza QR sotto mano: cerca l&apos;articolo per carico, scarico o conteggio.
        </p>
        <Link href="/magazzino/materiale-elettrico" className="text-xs underline" style={{ color: "var(--color-primary)" }}>← Magazzino</Link>
      </div>
      <CercaArticoloElettricoForm articoli={articoli} />
    </div>
  );
}
