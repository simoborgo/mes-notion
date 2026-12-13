import { redirect } from "next/navigation";
import { getSession, MAGAZZINO_MATERIALE_ELETTRICO_ROLES } from "@/lib/auth";
import ScansioneMaterialeElettrico from "@/components/ScansioneMaterialeElettrico";

export const dynamic = "force-dynamic";

export default async function ScansioneMaterialeElettricoPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!MAGAZZINO_MATERIALE_ELETTRICO_ROLES.includes(session.role)) redirect("/");
  return <ScansioneMaterialeElettrico />;
}
