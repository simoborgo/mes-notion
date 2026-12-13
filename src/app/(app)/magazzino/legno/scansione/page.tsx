import { redirect } from "next/navigation";
import { getSession, MAGAZZINO_LEGNO_ROLES } from "@/lib/auth";
import ScansioneLegno from "@/components/ScansioneLegno";

export const dynamic = "force-dynamic";

export default async function ScansioneLegnoPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!MAGAZZINO_LEGNO_ROLES.includes(session.role)) redirect("/");
  return <ScansioneLegno />;
}
