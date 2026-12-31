import { z } from "zod";

export const profileSchema = z.object({
  first_name: z.string().trim().min(1, "Le prénom est obligatoire."),
  last_name: z.string().trim().min(1, "Le nom est obligatoire."),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+ .()-]*$/, "Numéro de téléphone invalide.")
    .max(20, "20 caractères maximum."),
});

export type ProfileValues = z.infer<typeof profileSchema>;

/** The rules a browser can check; the server also refuses the common ones. */
export const newPassword = z
  .string()
  .min(12, "12 caractères minimum.")
  .regex(/[^0-9]/, "Le mot de passe ne peut pas contenir que des chiffres.");
  
export const passwordSchema = z
  .object({
    old_password: z.string().min(1, "Saisissez votre mot de passe actuel."),
    new_password: newPassword,
    confirm: z.string(),
  })
  .refine((values) => values.new_password === values.confirm, {
    path: ["confirm"],
    message: "Les deux mots de passe ne correspondent pas.",
  });

export type PasswordValues = z.infer<typeof passwordSchema>;
