import { z } from "zod";

const time = z
  .string()
  .regex(/^\d{2}:\d{2}$/, "Indiquez une heure, par exemple 09:00.");

export const slotFormSchema = z
  .object({
    date: z.string().min(1, "Choisissez une date."),
    planned_start: time,
    planned_end: time,
    type: z.enum(["work", "leave", "sick", "training"]),
    work_mode: z.enum(["office", "remote"]),
  })
  .refine((values) => values.planned_end > values.planned_start, {
    path: ["planned_end"],
    message: "La fin doit être après le début.",
  });

export type SlotFormValues = z.infer<typeof slotFormSchema>;
