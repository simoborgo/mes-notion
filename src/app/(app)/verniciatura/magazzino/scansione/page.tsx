import { redirect } from "next/navigation";
import { getSession, MAGAZZINO_VERNICI_ROLES } from "@/lib/auth";
import ScansioneVernici from "@/components/ScansioneVernici";

export const dynamic = "force-dynamic";

export default async function ScansioneVerniciPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!MAGAZZINO_VERNICI_ROLES.includes(session.role)) redirect("/");
  return <ScansioneVernici />;
}
