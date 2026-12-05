import { redirect } from "next/navigation";
import { getSession, FERRAMENTA_ROLES } from "@/lib/auth";
import ScansioneFerramenta from "@/components/ScansioneFerramenta";

export const dynamic = "force-dynamic";

export default async function ScansioneFerramentaPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!FERRAMENTA_ROLES.includes(session.role)) redirect("/");
  return <ScansioneFerramenta />;
}
