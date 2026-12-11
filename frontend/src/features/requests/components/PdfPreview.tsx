import { useEffect, useState } from 'react';
import { sdk } from '../../../services/sdk';
import { getErrorMessage } from '../../../utils/get-error-message';

type Loaded = { noticeId: number; url: string } | { noticeId: number; error: string };

export function PdfPreview({ noticeId }: { noticeId: number }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;

    sdk.notices
      .pdf(noticeId)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setLoaded({ noticeId, url: objectUrl });
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoaded({ noticeId, error: getErrorMessage(err) });
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [noticeId]);

  const current = loaded?.noticeId === noticeId ? loaded : null;

  return (
    <div className="flex h-full w-full max-w-[860px] flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-md">
      {current && 'url' in current ? (
        <iframe title="Vista previa del PDF" src={current.url} className="h-full w-full flex-1 border-0" />
      ) : (
        <p className="m-auto px-6 text-center text-[13px] text-muted" role={current ? 'alert' : 'status'}>
          {current ? current.error : 'Cargando vista previa...'}
        </p>
      )}
    </div>
  );
}