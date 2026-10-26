import { z } from "zod";

/** Fields of the team form; members are managed from the team panel. */
export const teamSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Le nom doit contenir au moins 2 caractères")
    .max(100, "100 caractères maximum"),
  description: z.string().trim().max(500, "500 caractères maximum"),
  manager_id: z.string().min(1, "Choisissez un manager"),
});

export type TeamFormValues = z.infer<typeof teamSchema>;
