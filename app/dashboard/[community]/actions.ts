"use server";

import * as ops from "@/lib/dashboard";
import { getStore } from "@/lib/store";
import { currentAdmin } from "../session";

// Server actions for the dashboard. Each re-checks the session: actions are
// reachable by direct POST, not only through the pages. Inputs are validated
// in lib/dashboard.ts with the API's schemas.

async function withAdmin<T>(fn: (admin: NonNullable<Awaited<ReturnType<typeof currentAdmin>>>) => Promise<ops.Result<T>>): Promise<ops.Result<T>> {
  const admin = await currentAdmin();
  if (!admin) return { ok: false, error: "signed_out", message: "Your session has ended. Sign in again." };
  return fn(admin);
}

export async function scoreAction(community: string, input: unknown) {
  return withAdmin(async (a) => ops.scoreRows(await getStore(), a, community, input));
}

export async function importAction(community: string, input: unknown) {
  return withAdmin(async (a) => ops.importRows(await getStore(), a, community, input));
}

export async function exportAction(community: string, input: unknown) {
  return withAdmin(async (a) => ops.exportFor(await getStore(), a, community, input));
}

export async function forgetAction(community: string, input: unknown) {
  return withAdmin(async (a) => ops.forgetFor(await getStore(), a, community, input));
}

export async function logRequestAction(community: string, input: unknown) {
  return withAdmin(async (a) => ops.logRequest(await getStore(), a, community, input));
}

export async function setRequestStatusAction(community: string, id: unknown, status: unknown) {
  return withAdmin(async (a) => ops.setRequestStatus(await getStore(), a, community, id, status));
}
