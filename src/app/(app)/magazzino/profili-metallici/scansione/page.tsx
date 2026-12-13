import { redirect } from "next/navigation";
import { getSession, MAGAZZINO_PROFILI_METALLICI_ROLES } from "@/lib/auth";
import ScansioneProfiliMetallici from "@/components/ScansioneProfiliMetallici";

export const dynamic = "force-dynamic";

export default async function ScansioneProfiliMetalliciPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!MAGAZZINO_PROFILI_METALLICI_ROLES.includes(session.role)) redirect("/");
  return <ScansioneProfiliMetallici />;
}
