import { z } from "zod";

const poles = [
  "it",
  "finance",
  "hr",
  "operations",
  "customer_service",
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
  password: z
    .string()
    .refine(
      (value) => value === "" || value.length >= 12,
      "12 caractères minimum.",
    )
    .refine(
      (value) => value === "" || /[^0-9]/.test(value),
      "Le mot de passe ne peut pas contenir que des chiffres.",
    ),
});

export type UserFormValues = z.infer<typeof userFormSchema>;
