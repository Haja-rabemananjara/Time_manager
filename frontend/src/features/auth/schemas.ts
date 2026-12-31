import { z } from "zod";

import { newPassword } from "@/features/account/schemas";

const email = z
  .string()
  .trim()
  .min(1, "Saisissez votre adresse e-mail.")
  .email("Cette adresse e-mail n'est pas valide.");

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Saisissez votre mot de passe."),
  remember: z.boolean(),
});

export type LoginValues = z.infer<typeof loginSchema>;

export const forgotSchema = z.object({ email });

export type ForgotValues = z.infer<typeof forgotSchema>;

export const resetSchema = z
  .object({ new_password: newPassword, confirm: z.string() })
  .refine((values) => values.new_password === values.confirm, {
    path: ["confirm"],
    message: "Les deux mots de passe ne correspondent pas.",
  });

export type ResetValues = z.infer<typeof resetSchema>;
