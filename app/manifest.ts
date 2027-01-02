import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'GradReach · Research workspace',
    short_name: 'GradReach',
    description: 'Find MSc programs, professors and funding. Track your applications privately.',
    start_url: '/workspace',
    display: 'standalone',
    background_color: '#f3f4ee',
    theme_color: '#176c55',
    icons: [
      { src: '/api/icon?size=192', sizes: '192x192', type: 'image/png' },
      { src: '/api/icon?size=512', sizes: '512x512', type: 'image/png' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: '/apple-icon', sizes: '180x180', type: 'image/png', purpose: 'any' },
    ],
  };
}
