import { z } from "zod";

export const teamSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Le nom doit contenir au moins 2 caractères")
    .max(80),
  description: z.string().trim().max(500, "500 caractères maximum"),
  managerId: z.string().min(1, "Choisissez un manager"),
  memberIds: z.array(z.string()),
});
export type TeamFormValues = z.infer<typeof teamSchema>;

export type User = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: "employee" | "manager";
};
export type Team = {
  id: string;
  name: string;
  description: string;
  manager: User;
  members: User[];
};
