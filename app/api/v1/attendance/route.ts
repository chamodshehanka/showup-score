import { handler } from "@/lib/http";
import { attendanceRequest } from "@/lib/schemas";
import { recordAttendance } from "@/lib/service";

export const POST = handler("v1/attendance", attendanceRequest, ({ store, community, body }) => recordAttendance(store, community, body));
