'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

// Errors thrown while rendering are caught by React, so they have to be reported from here.
export default function GlobalError({ error }: { error: Error }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  return (
    <html lang="en">
      <body>
        <h1>Something went wrong</h1>
      </body>
    </html>
  );
}
