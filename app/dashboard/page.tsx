import { redirect } from "next/navigation";
import { requireAdmin } from "./session";

export default async function DashboardHome() {
  const admin = await requireAdmin();
  redirect(`/dashboard/${admin.communities[0]}`);
}
