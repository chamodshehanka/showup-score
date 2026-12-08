import { handler } from "@/lib/http";
import { personRequest } from "@/lib/schemas";
import { exportPerson } from "@/lib/service";

export const POST = handler("v1/export", personRequest, ({ store, community, body }) => exportPerson(store, community, body));
