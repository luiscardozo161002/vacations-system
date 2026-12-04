import { config } from '../config';

const LETTER = /[A-Za-z]/;
const DIGIT = /\d/;

export const passwordHint = `Entre ${config.passwordMinLength} y ${config.passwordMaxLength} caracteres, con al menos una letra y un número.`;

export function passwordProblem(password: string, label = 'La contraseña'): string | null {
  if (password.length < config.passwordMinLength) return `${label} debe tener al menos ${config.passwordMinLength} caracteres.`;
  if (new TextEncoder().encode(password).length > config.passwordMaxLength) {
    return `${label} admite máximo ${config.passwordMaxLength} caracteres.`;
  }
  if (!LETTER.test(password) || !DIGIT.test(password)) return `${label} debe incluir al menos una letra y un número.`;
  return null;
}
