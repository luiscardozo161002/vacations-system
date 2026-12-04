import { describe, expect, it } from 'vitest';
import { passwordProblem } from './password';

describe('passwordProblem', () => {
  it('acepta una contraseña con letras y números', () => {
    expect(passwordProblem('Vacaciones2026')).toBeNull();
  });

  it('explica cada requisito que falta', () => {
    expect(passwordProblem('Ab1')).toBe('La contraseña debe tener al menos 8 caracteres.');
    expect(passwordProblem('12345678')).toBe('La contraseña debe incluir al menos una letra y un número.');
    expect(passwordProblem('abcdefgh')).toBe('La contraseña debe incluir al menos una letra y un número.');
    expect(passwordProblem(`Ab1${'x'.repeat(80)}`)).toBe('La contraseña admite máximo 72 caracteres.');
  });

  it('usa el nombre del campo en el mensaje', () => {
    expect(passwordProblem('Ab1', 'La nueva contraseña')).toBe('La nueva contraseña debe tener al menos 8 caracteres.');
  });
});
