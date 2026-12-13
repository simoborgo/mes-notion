import { redirect } from "next/navigation";
import { getSession, MAGAZZINO_BORDI_ROLES } from "@/lib/auth";
import ScansioneBordi from "@/components/ScansioneBordi";

export const dynamic = "force-dynamic";

export default async function ScansioneBordiPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!MAGAZZINO_BORDI_ROLES.includes(session.role)) redirect("/");
  return <ScansioneBordi />;
}
