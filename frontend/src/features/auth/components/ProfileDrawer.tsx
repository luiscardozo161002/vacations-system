import { useEffect, useState } from 'react';
import type { CurrentUser } from '@vacations/sdk';
import { sdk } from '../../../services/sdk';
import { config } from '../../../config';
import { useFormSubmit } from '../../../hooks/use-form-submit';
import { initial } from '../../../utils/format';
import { passwordHint, passwordProblem } from '../../../utils/password';
import { FormDrawer } from '../../../components/organisms/FormDrawer';
import { TextField } from '../../../components/molecules/FormField';
import { useToast } from '../../../hooks/use-toast';
import { useAuth } from '../../../contexts/auth-context';
import { Avatar } from '../../../components/atoms/Avatar';
import { Divider } from '../../../components/atoms/Divider';

interface ProfileDrawerProps {
  user: CurrentUser;
  roleLabel: string;
  onClose: () => void;
}

export function ProfileDrawer({ user, roleLabel, onClose }: ProfileDrawerProps) {
  const { updateUser } = useAuth();
  const showToast = useToast();
  const [username, setUsername] = useState(user.username);
  const [email, setEmail] = useState(user.email);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [editing, setEditing] = useState(false);
  const { submitting, error, setError, submit } = useFormSubmit();

  const displayName = user.employee?.employee_name ?? user.username;
  const changingPassword = Boolean(newPassword || confirmPassword);
  const changingEmail = email.trim() !== user.email;
  const changed = username.trim() !== user.username || changingEmail || changingPassword;

  useEffect(() => {
    if (editing) document.getElementById('pf-name')?.focus();
  }, [editing]);

  const findProblem = (): string | null => {
    if (!username.trim() || !email.trim()) return 'Nombre y correo son obligatorios.';
    if ((changingPassword || changingEmail) && !currentPassword) {
      return `Escribe tu contraseña actual para cambiar ${changingPassword ? 'la contraseña' : 'el correo'}.`;
    }
    if (!changingPassword) return null;
    const problem = passwordProblem(newPassword, 'La nueva contraseña');
    if (problem) return problem;
    if (newPassword !== confirmPassword) return 'Las contraseñas no coinciden.';
    return null;
  };

  const validate = () => {
    const problem = findProblem();
    setError(problem);
    return problem === null;
  };

  const handleSubmit = () => {
    submit(async () => {
      const changes = {
        ...(username.trim() !== user.username ? { username: username.trim() } : {}),
        ...(changingEmail ? { email: email.trim(), currentPassword } : {}),
      };
      if (Object.keys(changes).length > 0) {
        updateUser(await sdk.auth.updateMe(changes));
      }
      if (changingPassword) {
        await sdk.auth.changePassword({ currentPassword, newPassword });
      }
      showToast('Perfil actualizado.');
      onClose();
    });
  };

  return (
    <FormDrawer
      title={editing ? 'Editar mi perfil' : 'Mi perfil'}
      submitLabel="Guardar cambios"
      confirm="¿Guardar los cambios de tu perfil?"
      validate={validate}
      submitDisabled={!changed}
      readOnly={!editing}
      onEdit={() => setEditing(true)}
      submitting={submitting}
      error={error}
      onClose={onClose}
      onSubmit={handleSubmit}
    >
      <div className="mb-[18px] flex items-center gap-3.5">
        <Avatar size="lg">{initial(displayName)}</Avatar>
        <div>
          <h2 className="text-lg">{displayName}</h2>
          <p className="text-[12.5px] text-muted">{roleLabel}</p>
        </div>
      </div>
      <TextField id="pf-name" label="Nombre de usuario" value={username} onChange={setUsername} maxLength={50} keepCase />
      <TextField
        id="pf-email"
        label="Correo electrónico"
        type="email"
        value={email}
        onChange={setEmail}
        maxLength={120}
      />
      {editing && (
        <>
          <Divider />
          <p className="mb-2.5 text-[12.5px] text-muted">
            Para cambiar tu correo o tu contraseña escribe tu contraseña actual. Deja la nueva en blanco si no quieres cambiarla.
          </p>
          <TextField
            id="pf-current-password"
            label="Contraseña actual"
            type="password"
            placeholder="••••••••"
            autoComplete="current-password"
            value={currentPassword}
            onChange={setCurrentPassword}
          />
          <TextField
            id="pf-password"
            label="Nueva contraseña"
            type="password"
            placeholder="••••••••"
            autoComplete="new-password"
            maxLength={config.passwordMaxLength}
            hint={passwordHint}
            value={newPassword}
            onChange={setNewPassword}
          />
          <TextField
            id="pf-password-confirm"
            label="Confirmar contraseña"
            type="password"
            placeholder="••••••••"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={setConfirmPassword}
          />
        </>
      )}
    </FormDrawer>
  );
}
