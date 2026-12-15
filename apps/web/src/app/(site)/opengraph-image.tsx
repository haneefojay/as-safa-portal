import { ImageResponse } from 'next/og';
import { SCHOOL_NAME } from '@/components/shells/crest';
import { SITE_IMAGE_COLOURS } from '@/config/brand';
import { FALLBACK_MOTTO } from '@/content/site';

export const alt = `${SCHOOL_NAME}, Agbara-Igbesa, Ogun State`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const { navy, gold, cream, white } = SITE_IMAGE_COLOURS;

/**
 * The picture shown when a website link is shared on WhatsApp or Facebook (FE-8.1): the crest,
 * name and motto on navy. TODO(content): the crest is the placeholder shield until the school's
 * logo is approved (Q16).
 */
export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 64,
        padding: '0 96px',
        background: navy,
        borderBottom: `16px solid ${gold}`,
      }}
    >
      <svg width="200" height="240" viewBox="0 0 40 48">
        <path
          d="M20 1.5 37.5 7v15.6c0 11-7.3 19.4-17.5 23.9C9.8 42 2.5 33.6 2.5 22.6V7L20 1.5Z"
          fill={gold}
        />
        <path
          d="M20 5.6 33.7 9.9v12.7c0 8.9-5.7 15.9-13.7 19.8-8-3.9-13.7-10.9-13.7-19.8V9.9L20 5.6Z"
          fill={navy}
        />
        <path d="M11 20.5c3-1.2 6-1 9 .8v10.2c-3-1.8-6-2-9-.8V20.5Z" fill={cream} />
        <path d="M29 20.5c-3-1.2-6-1-9 .8v10.2c3-1.8 6-2 9-.8V20.5Z" fill={gold} />
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ fontSize: 76, fontWeight: 700, color: white, lineHeight: 1.05 }}>
          {SCHOOL_NAME}
        </div>
        <div style={{ fontSize: 38, color: gold }}>{FALLBACK_MOTTO}</div>
        <div style={{ fontSize: 30, color: cream }}>Nursery to SS3, Agbara-Igbesa, Ogun State</div>
      </div>
    </div>,
    size,
  );
}
