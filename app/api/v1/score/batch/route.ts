import { handler } from "@/lib/http";
import { scoreBatchRequest } from "@/lib/schemas";
import { scoreBatch } from "@/lib/service";

export const POST = handler("v1/score/batch", scoreBatchRequest, ({ store, community, body }) => scoreBatch(store, community, body.applicants), (b) => b.applicants.length);
