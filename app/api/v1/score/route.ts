import { handler } from "@/lib/http";
import { scoreRequest } from "@/lib/schemas";
import { scoreOne } from "@/lib/service";

export const POST = handler("v1/score", scoreRequest, ({ store, community, body }) => scoreOne(store, community, body));
