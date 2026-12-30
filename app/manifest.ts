import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'GradReach · Research workspace',
    short_name: 'GradReach',
    description: 'Find MSc programs, professors and funding. Track your applications privately.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f3f4ee',
    theme_color: '#176c55',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: '/apple-icon', sizes: '180x180', type: 'image/png', purpose: 'any' },
    ],
  };
}
