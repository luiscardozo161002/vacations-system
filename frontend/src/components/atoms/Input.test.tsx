import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Input, Textarea } from './Input';

describe('Input con contraseña', () => {
  it('oculta la contraseña y la muestra con el ojito', () => {
    render(<Input type="password" aria-label="Contraseña" defaultValue="secreta123" />);
    const input = screen.getByLabelText('Contraseña') as HTMLInputElement;

    expect(input.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));
    expect(input.type).toBe('text');
    expect(input.value).toBe('secreta123');

    fireEvent.click(screen.getByRole('button', { name: 'Ocultar contraseña' }));
    expect(input.type).toBe('password');
  });

  it('el ojito no envía el formulario', () => {
    let submitted = false;
    render(
      <form onSubmit={(e) => { e.preventDefault(); submitted = true; }}>
        <Input type="password" aria-label="Contraseña" />
      </form>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));

    expect(submitted).toBe(false);
  });

  it('un campo normal no lleva ojito', () => {
    render(<Input type="email" aria-label="Correo" />);

    expect(screen.queryByRole('button')).toBeNull();
  });
});

function Controlled({ type, keepCase }: { type?: string; keepCase?: boolean }) {
  const [value, setValue] = useState('');
  return <Input aria-label="campo" type={type} keepCase={keepCase} value={value} onChange={(e) => setValue(e.target.value)} />;
}

const write = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const valueOf = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;

describe('Input', () => {
  it('escribe en mayúsculas lo que el usuario teclea', () => {
    render(<Controlled />);

    write('campo', 'juan pérez ñandú');

    expect(valueOf('campo')).toBe('JUAN PÉREZ ÑANDÚ');
  });

  it('entrega la mayúscula a quien escucha el cambio', () => {
    let received = '';
    render(<Input aria-label="campo" onChange={(e) => (received = e.target.value)} />);

    write('campo', 'abc');

    expect(received).toBe('ABC');
  });

  it('respeta los campos de correo, número y los que piden conservar el tipo de letra', () => {
    render(
      <>
        <Controlled type="email" />
        <Input aria-label="usuario" keepCase onChange={() => undefined} />
      </>,
    );

    write('campo', 'ana@empresa.com');
    write('usuario', 'ana.lopez');

    expect(valueOf('campo')).toBe('ana@empresa.com');
    expect(valueOf('usuario')).toBe('ana.lopez');
  });

  it('la contraseña no cambia de tipo de letra', () => {
    render(<Controlled type="password" />);

    write('campo', 'Secreta1');

    expect(valueOf('campo')).toBe('Secreta1');
  });
});

describe('Textarea', () => {
  it('escribe las observaciones en mayúsculas', () => {
    render(<Textarea aria-label="obs" onChange={() => undefined} />);

    fireEvent.change(screen.getByLabelText('obs'), { target: { value: 'salió temprano' } });

    expect((screen.getByLabelText('obs') as HTMLTextAreaElement).value).toBe('SALIÓ TEMPRANO');
  });
});