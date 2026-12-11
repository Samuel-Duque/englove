'use client';

import React, { useEffect } from 'react';
import { ErrorState } from '../components/error-state';
import { captureClientError } from '../lib/observability';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    captureClientError(error, {
      boundary: 'global-error',
      digest: error?.digest,
    });
  }, [error]);

  return (
    <html lang="es">
      <body className="antialiased min-h-screen flex items-center justify-center p-6 bg-white">
        <ErrorState
          variant="kids"
          onRetry={() => reset()}
        />
      </body>
    </html>
  );
}
