import type { Metadata } from 'next';
import GameClient from '@/components/GameClient';

export const metadata: Metadata = {
  title: 'CampusSync GAME',
  description: 'CampusSyncの惑星・宇宙船・戦闘機ゲーム完全版。',
  robots: { index: false, follow: false },
};

export default function GamePage() {
  return <GameClient />;
}
