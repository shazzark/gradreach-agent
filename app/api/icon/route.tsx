import { ImageResponse } from 'next/og';

export function GET(request: Request) {
  const size = new URL(request.url).searchParams.get('size') === '512' ? 512 : 192;
  return new ImageResponse(
    <div style={{ display: 'flex', width: size, height: size, background: '#064e3b', color: 'white',
      alignItems: 'center', justifyContent: 'center', fontSize: size * .58, fontWeight: 700 }}>
      G<span style={{ width: size * .1, height: size * .1, borderRadius: '50%', background: '#f4b942', marginTop: -size * .36 }}/>
    </div>, { width: size, height: size });
}
