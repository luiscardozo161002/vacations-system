import { useState } from 'react';
import { useToast } from '../hooks/use-toast';
import { refreshData } from '../services/query-client';

export function useRecordForm<T = null>(initiallyOpen = false) {
  const showToast = useToast();
  const [form, setForm] = useState<{ record: T | null } | null>(initiallyOpen ? { record: null } : null);

  const close = () => setForm(null);

  const saved = (message: string) => {
    close();
    showToast(message);
    refreshData();
  };

  return {
    isOpen: form !== null,
    record: form?.record ?? null,
    open: (record: T | null = null) => setForm({ record }),
    close,
    saved,
  };
}
