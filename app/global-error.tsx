'use client';

import './globals.css';
import PageError from './error.tsx';

export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return <html lang="en"><body><title>GradReach | Page unavailable</title><PageError {...props}/></body></html>;
}
