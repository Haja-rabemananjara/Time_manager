import { MODE_LABELS, TYPE_LABELS, type Schedule } from "./types";

/** Who is looking at the slot: health reasons stay between the person and the admin. */
export type Viewer = { id?: string; role: "employee" | "manager" | "admin" };

export function slotLabel(slot: Schedule, viewer: Viewer): string {
  if (slot.type === "work") {
    const mode = MODE_LABELS[slot.work_mode];
    return slot.work_mode === "remote" && slot.remote_status === "pending"
      ? `${mode} (en attente)`
      : mode;
  }
  const hidden =
    slot.type === "sick" &&
    viewer.role !== "admin" &&
    viewer.id !== slot.user.id;
  return hidden ? "Absence" : TYPE_LABELS[slot.type];
}
