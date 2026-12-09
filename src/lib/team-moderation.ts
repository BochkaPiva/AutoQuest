export type TeamCreation = { name: string; status: "pending" | "approved" | "rejected"; reason: string | null };
export type TeamProfile = { id: string; motto: string | null; hasPicture: boolean; canManage: boolean; deputies: string[] };

export function teamPictureUrl(id: string, application = false) {
  return `/api/team-picture/${id}${application ? "?application=1" : ""}`;
}
