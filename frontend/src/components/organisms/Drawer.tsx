import type { FormEvent, ReactNode } from 'react';
import { cn } from '../../utils/cn';
import { Modal, ModalBody, ModalFooter, ModalHeader } from './Modal';

interface DrawerProps {
  title: string;
  onClose: () => void;
  onSubmit?: (e: FormEvent) => void;
  noValidate?: boolean;
  footer?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}

const PANEL = 'flex h-full flex-col overflow-y-auto';
const SIZE = 'h-full w-full max-w-[420px] shadow-[-8px_0_24px_rgba(15,23,42,0.12)]';

export function Drawer({ title, onClose, onSubmit, noValidate, footer, aside, children }: DrawerProps) {
  const content = (
    <>
      <ModalHeader title={title} />
      <ModalBody>{children}</ModalBody>
      {footer && <ModalFooter>{footer}</ModalFooter>}
    </>
  );

  const panel = onSubmit ? (
    <form className={PANEL} onSubmit={onSubmit} noValidate={noValidate}>
      {content}
    </form>
  ) : (
    <div className={PANEL}>{content}</div>
  );

  if (!aside) {
    return (
      <Modal onClose={onClose} className={cn('top-0 right-0', SIZE)}>
        {panel}
      </Modal>
    );
  }

  return (
    <Modal onClose={onClose} className="pointer-events-none inset-0 flex bg-transparent">
      <div className="pointer-events-auto flex min-w-0 flex-1 items-stretch justify-center p-6 mobile:hidden">{aside}</div>
      <div className={cn('pointer-events-auto ml-auto bg-surface', SIZE)}>{panel}</div>
    </Modal>
  );
}