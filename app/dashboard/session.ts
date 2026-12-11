import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { adminFromSession, SESSION_COOKIE, type Admin } from "@/lib/session";

// Server-side guards for dashboard pages and actions. Every page and every
// server action calls one of these: server actions are reachable by direct
// POST, so the layout's check alone is not enough.

export async function currentAdmin(): Promise<Admin | null> {
  return adminFromSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function requireAdmin(): Promise<Admin> {
  const admin = await currentAdmin();
  if (!admin) redirect("/dashboard/sign-in");
  return admin;
}

/** The organizer, if they run this community; otherwise 404 (no hint whether it exists). */
export async function requireCommunity(community: string): Promise<Admin> {
  const admin = await requireAdmin();
  if (!admin.communities.includes(community)) notFound();
  return admin;
}
