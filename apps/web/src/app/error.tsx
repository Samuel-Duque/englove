'use client';

import React, { useEffect } from 'react';
import { ErrorState } from '../components/error-state';
import { captureClientError } from '../lib/observability';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    captureClientError(error, {
      boundary: 'error-boundary',
      digest: error?.digest,
    });
  }, [error]);

  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <ErrorState
        variant="kids"
        onRetry={() => reset()}
      />
    </div>
  );
}
