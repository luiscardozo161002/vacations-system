import type { EmployeeAccess } from '@vacations/sdk';
import { formatDate } from '../../../utils/format';
import { Dialog } from '../../../components/organisms/Dialog';
import { Button } from '../../../components/atoms/Button';
import { KeyValue, KeyValueGrid } from '../../../components/molecules/KeyValue';

export interface GrantedAccess extends EmployeeAccess {
  employee_name: string;
}

interface AccessDialogProps {
  access: GrantedAccess;
  onClose: () => void;
}

export function AccessDialog({ access, onClose }: AccessDialogProps) {
  const expires = formatDate(access.account.temporary_password_expires_at ?? '');

  return (
    <Dialog
      title="Acceso del trabajador"
      onClose={onClose}
      footer={
        <Button onClick={onClose} data-autofocus>
          Entendido
        </Button>
      }
    >
      <p>
        {access.email_sent ? (
          <>
            Enviamos el acceso al correo de <strong>{access.employee_name}</strong>. La contraseña temporal solo llega a su
            correo; deberá cambiarla al entrar y, si no lo hace antes del {expires}, vencerá y tendrás que reenviarle el acceso.
          </>
        ) : (
          <>
            No pudimos enviar el correo a <strong>{access.employee_name}</strong>. Por seguridad la contraseña temporal no se
            muestra: revisa el correo y reenvíale el acceso desde su perfil.
          </>
        )}
      </p>
      <KeyValueGrid className="mt-3.5">
        <KeyValue label="Correo">{access.account.email}</KeyValue>
        <KeyValue label="Usuario">{access.account.username}</KeyValue>
      </KeyValueGrid>
    </Dialog>
  );
}
