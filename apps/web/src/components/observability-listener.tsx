'use client';

import { useEffect } from 'react';
import { captureClientError } from '../lib/observability';

export function ObservabilityListener() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      captureClientError(event.error ?? event.message, {
        boundary: 'window-error',
      });
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      captureClientError(event.reason, {
        boundary: 'unhandled-rejection',
      });
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);

    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, []);

  return null;
}
