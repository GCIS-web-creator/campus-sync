import type { Metadata } from 'next';
import PartsLab from '@/components/parts/PartsLab';

export const metadata: Metadata = {
  title: 'CampusSync GAME — 装備テスト場',
  description: '戦闘機の装備を3Dで試して、パラメータを書き出すページ。',
  robots: { index: false, follow: false },
};

export default function PartsPage() {
  return <PartsLab />;
}
