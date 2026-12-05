import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, FERRAMENTA_ROLES, KIT_COMMESSA_CREA_ROLES } from "@/lib/auth";
import { getArticoliFerramenta } from "@/lib/articoliFerramentaRepository";
import FerramentaHome from "@/components/FerramentaHome";
import FerramentaSubNav from "@/components/FerramentaSubNav";

export const dynamic = "force-dynamic";

export default async function FerramentaPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!KIT_COMMESSA_CREA_ROLES.includes(session.role)) redirect("/");
  // ufficio_tecnico non ha accesso a giacenze/anagrafica — l'unica sezione Ferramenta sua è
  // Kit Commessa, quindi lo mandiamo dritto lì invece di mostrargli questa pagina.
  if (!FERRAMENTA_ROLES.includes(session.role)) redirect("/ferramenta/kit-commessa");

  const articoli = await getArticoliFerramenta();

  return (
    <div className="space-y-4">
      <FerramentaSubNav canManage={FERRAMENTA_ROLES.includes(session.role)} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
            Ferramenta
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--color-grey-mid)" }}>
            Scorte magazzino ferramenta — segnala vaschette vuote o consumi
          </p>
        </div>
        <Link
          href="/ferramenta/scansione"
          className="text-sm px-4 py-2 rounded-lg font-semibold whitespace-nowrap text-white hover:opacity-90"
          style={{ background: "var(--color-primary)" }}
        >
          Scansiona
        </Link>
      </div>
      <FerramentaHome articoli={articoli} />
    </div>
  );
}
