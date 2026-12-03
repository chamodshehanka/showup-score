import { handler } from "@/lib/http";
import { forgetRequest } from "@/lib/schemas";
import { forgetPerson } from "@/lib/service";

export const POST = handler("v1/forget", forgetRequest, ({ store, community, body }) => forgetPerson(store, community, body));
