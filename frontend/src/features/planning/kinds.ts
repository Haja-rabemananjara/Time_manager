import {
  BuildingIcon,
  CalendarOffIcon,
  GraduationCapIcon,
  HouseIcon,
  PlaneIcon,
  type LucideIcon,
} from "lucide-react";

import type { SlotKind } from "./labels";

type KindStyle = {
  icon: LucideIcon;
  /** Light fill of a slot. */
  tint: string;
  /** Icon colour, and the dot of the filter pills. */
  text: string;
  dot: string;
};

/**
 * One colour per kind of slot (tokens --slot-* in index.css), like the event
 * colours of a calendar app. The label always says the same thing in words,
 * and a sick leave looks like any hidden "Absence", so the colour never gives
 * away a reason the label hides.
 */
export const KIND_STYLES: Record<SlotKind, KindStyle> = {
  office: {
    icon: BuildingIcon,
    tint: "bg-slot-office/12",
    text: "text-slot-office",
    dot: "bg-slot-office",
  },
  remote: {
    icon: HouseIcon,
    tint: "bg-slot-remote/12",
    text: "text-slot-remote",
    dot: "bg-slot-remote",
  },
  training: {
    icon: GraduationCapIcon,
    tint: "bg-slot-training/12",
    text: "text-slot-training",
    dot: "bg-slot-training",
  },
  leave: {
    icon: PlaneIcon,
    tint: "bg-slot-leave/12",
    text: "text-slot-leave",
    dot: "bg-slot-leave",
  },
  sick: {
    icon: CalendarOffIcon,
    tint: "bg-slot-absence/12",
    text: "text-slot-absence",
    dot: "bg-slot-absence",
  },
};

/** Solid colours for the person avatars, always the same for the same person. */
const AVATARS = [
  "bg-slot-office",
  "bg-slot-remote",
  "bg-slot-training",
  "bg-slot-leave",
  "bg-slot-absence",
];

export function avatarColour(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATARS[hash % AVATARS.length];
}
