import { useState, type FormEvent } from 'react';
import { sdk } from '../services/sdk';
import { config } from '../config';
import { getErrorMessage } from '../utils/get-error-message';
import { passwordHint, passwordProblem } from '../utils/password';
import { TextField } from '../components/molecules/FormField';
import { LoginCard } from '../layouts/LoginCard';
import { LinkButton } from '../components/atoms/LinkButton';
import { Button } from '../components/atoms/Button';
import { FieldError } from '../components/atoms/FieldText';

const goToLogin = () => window.location.assign('/');

export function ResetPasswordPage() {
  const token = new URLSearchParams(window.location.search).get('token');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(newPassword, 'La nueva contraseña');
    if (problem) {
      setError(problem);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await sdk.auth.confirmPasswordReset({ token: token ?? '', newPassword });
      setDone(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <LoginCard title="Contraseña actualizada" subtitle="Ya puedes iniciar sesión con tu nueva contraseña.">
        <Button className="w-full" onClick={goToLogin}>
          Iniciar sesión
        </Button>
      </LoginCard>
    );
  }

  if (!token) {
    return (
      <LoginCard title="Enlace no válido" subtitle="El enlace de restablecimiento está incompleto. Pide uno nuevo desde el inicio de sesión.">
        <Button className="w-full" onClick={goToLogin}>
          Ir a iniciar sesión
        </Button>
      </LoginCard>
    );
  }

  return (
    <LoginCard title="Nueva contraseña" subtitle="Elige la contraseña con la que vas a entrar al sistema.">
      <form onSubmit={handleSubmit}>
        <TextField
          id="reset-password"
          label="Nueva contraseña"
          type="password"
          autoComplete="new-password"
          maxLength={config.passwordMaxLength}
          value={newPassword}
          onChange={setNewPassword}
          required
          hint={passwordHint}
        />
        <TextField
          id="reset-password-confirm"
          label="Confirmar contraseña"
          type="password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          required
        />
        {error && <FieldError>{error}</FieldError>}
        <div className="mt-1 mb-5 flex items-center justify-between text-sm">
          <LinkButton onClick={goToLogin}>Volver a iniciar sesión</LinkButton>
        </div>
        <Button type="submit" className="w-full" disabled={submitting}>
          Guardar contraseña
        </Button>
      </form>
    </LoginCard>
  );
}
