import { handler } from "@/lib/http";
import { attendanceBatchRequest } from "@/lib/schemas";
import { recordAttendanceBatch } from "@/lib/service";

export const POST = handler("v1/attendance/batch", attendanceBatchRequest, ({ store, community, body }) => recordAttendanceBatch(store, community, body.records), (b) => b.records.length);
