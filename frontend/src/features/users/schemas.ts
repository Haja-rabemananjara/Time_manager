import { z } from "zod";

const poles = [
  "technical",
  "customer_support",
  "compliance",
  "marketing",
  "research_development",
] as const;

export const userFormSchema = z.object({
  first_name: z.string().trim().min(1, "Le prénom est obligatoire."),
  last_name: z.string().trim().min(1, "Le nom est obligatoire."),
  email: z
    .string()
    .trim()
    .min(1, "L'adresse e-mail est obligatoire.")
    .email("Adresse e-mail invalide."),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+ .()-]*$/, "Numéro de téléphone invalide.")
    .max(20, "20 caractères maximum."),
  role: z.enum(["employee", "manager", "admin"]),
  pole: z.union([z.enum(poles), z.literal("")]),
});

export type UserFormValues = z.infer<typeof userFormSchema>;
