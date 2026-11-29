import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import LiffPortalClient from './LiffPortalClient';
import { OKINAWA_ST_MODE } from '@/lib/st-mode/okinawa-st';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: '学校情報ポータル | CampusSync',
  description: 'ログイン不要で学校公開情報を確認できるCampusSyncポータル。',
};

function tokyoDateKey(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export default function LiffPortalPage() {
  const today = tokyoDateKey();

  // The ST portal is available as a preparation/preview page before departure.
  // During Dec 4–7 the same route becomes the active trip-day portal.
  if (today >= OKINAWA_ST_MODE.previewStartDate && today <= OKINAWA_ST_MODE.endDate) {
    redirect('/liff/st-mode');
  }

  return <LiffPortalClient environment={process.env.NODE_ENV === 'production' ? 'production' : 'development'} />;
}
