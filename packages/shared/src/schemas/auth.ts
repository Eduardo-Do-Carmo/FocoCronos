import { z } from "zod";

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome").max(120),
  email: z.string().trim().email("E-mail invalido").max(180),
  password: z
    .string()
    .min(8, "A senha deve ter no minimo 8 caracteres")
    .regex(/[A-Z]/, "Inclua uma letra maiuscula")
    .regex(/[a-z]/, "Inclua uma letra minuscula")
    .regex(/[0-9]/, "Inclua um numero")
});

export const loginSchema = z.object({
  email: z.string().trim().email("E-mail invalido"),
  password: z.string().min(1, "Informe a senha")
});

export const requestPasswordResetSchema = z.object({
  email: z.string().trim().email("E-mail invalido")
});

export const confirmPasswordResetSchema = z.object({
  token: z.string().min(16),
  password: registerSchema.shape.password
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
