import { MODE_LABELS, TYPE_LABELS, type Schedule } from "./types";

/** Who is looking at the slot: health reasons stay between the person and the admin. */
export type Viewer = { id?: string; role: "employee" | "manager" | "admin" };

export function slotLabel(slot: Schedule, viewer: Viewer): string {
  if (slot.type === "work") {
    if (isRefusedRemote(slot))
      return `${MODE_LABELS.office} (télétravail refusé)`;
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

/** What a slot is about, for its colour and the filter pills. */
export type SlotKind = "office" | "remote" | "training" | "leave" | "sick";

export const KIND_LABELS: Record<SlotKind, string> = {
  office: "Bureau",
  remote: "Télétravail",
  training: "Formation",
  leave: "Congé",
  sick: "Absence",
};

/** A refused remote day is spent at the office. */
function isRefusedRemote(slot: Schedule) {
  return slot.work_mode === "remote" && slot.remote_status === "rejected";
}

export function slotKind(slot: Schedule): SlotKind {
  if (slot.type === "work")
    return slot.work_mode === "remote" && !isRefusedRemote(slot)
      ? "remote"
      : "office";
  return slot.type;
}
