import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getActiveLineBot } from '@/lib/line-bot-rotation';
import { applyCampusSyncFlexFooters } from '@/lib/line-flex-footer';
import { recordLineDeliveryResponse } from '@/lib/line-delivery-audit';
import { verifyAdminSessionRequest } from '@/lib/admin-auth';
import { ST_MODE_LIFF_URL } from '@/lib/st-mode/okinawa-st';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function retryKey(): string {
  const chars = createHash('sha256')
    .update('campussync:okinawa-st:day-1:official-account-test:2026-12-04')
    .digest('hex')
    .slice(0, 32)
    .split('');
  chars[12] = '4';
  chars[16] = ((parseInt(chars[16], 16) & 3) | 8).toString(16);
  const value = chars.join('');
  return value.slice(0, 8) + '-' + value.slice(8, 12) + '-' + value.slice(12, 16) + '-' + value.slice(16, 20) + '-' + value.slice(20);
}

function buildDayOneFlex(): Record<string, unknown> {
  return {
    type: 'flex',
    altText: '沖縄研修旅行 DAY 1｜羽田集合・JAL909・平和学習',
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#082F49',
        paddingAll: '20px',
        spacing: 'sm',
        contents: [
          { type: 'text', text: 'CAMPUSSYNC  /  OKINAWA ST', size: 'xs', color: '#67E8F9', weight: 'bold' },
          { type: 'text', text: 'STUDY TOUR 2026', size: 'xxl', color: '#FFFFFF', weight: 'bold', wrap: true },
          { type: 'text', text: 'DAY 1  ·  12/04 FRI', size: 'sm', color: '#BAE6FD', weight: 'bold' },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '18px',
        spacing: 'md',
        contents: [
          { type: 'text', text: '羽田から沖縄へ。1日目の共通予定を確認しましょう。', size: 'sm', color: '#334155', weight: 'bold', wrap: true },
          {
            type: 'box',
            layout: 'horizontal',
            spacing: 'md',
            alignItems: 'center',
            backgroundColor: '#E0F2FE',
            cornerRadius: '12px',
            paddingAll: '13px',
            contents: [
              { type: 'text', text: '08:00', size: 'xl', color: '#075985', weight: 'bold', flex: 0 },
              { type: 'text', text: '羽田空港 集合', size: 'sm', color: '#0C4A6E', weight: 'bold', flex: 1, wrap: true },
            ],
          },
          {
            type: 'box',
            layout: 'horizontal',
            spacing: 'md',
            alignItems: 'center',
            backgroundColor: '#F1F5F9',
            cornerRadius: '12px',
            paddingAll: '13px',
            contents: [
              { type: 'text', text: '09:40', size: 'xl', color: '#0F172A', weight: 'bold', flex: 0 },
              { type: 'box', layout: 'vertical', flex: 1, spacing: 'xs', contents: [
                { type: 'text', text: 'JAL909 羽田発', size: 'sm', color: '#0F172A', weight: 'bold', wrap: true },
                { type: 'text', text: '羽田 → 那覇', size: 'xs', color: '#64748B', wrap: true },
              ] },
            ],
          },
          {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            contents: [
              { type: 'text', text: '沖縄到着後', size: 'xs', color: '#0891B2', weight: 'bold' },
              { type: 'text', text: 'ひめゆりの塔・平和祈念公園で平和学習', size: 'sm', color: '#0F172A', weight: 'bold', wrap: true },
              { type: 'text', text: '那覇国際高校との交流', size: 'sm', color: '#0F172A', weight: 'bold', wrap: true },
              { type: 'text', text: '南西観光ホテルへ', size: 'sm', color: '#0F172A', weight: 'bold', wrap: true },
            ],
          },
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#FFF7ED',
            cornerRadius: '10px',
            paddingAll: '12px',
            contents: [
              { type: 'text', text: '時刻・号車別の詳細は学校の旅行のしおりを優先してください。', size: 'xs', color: '#9A3412', wrap: true },
            ],
          },
        ],
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '12px',
        backgroundColor: '#F8FAFC',
        spacing: 'sm',
        contents: [
          {
            type: 'button',
            style: 'primary',
            color: '#0E7490',
            action: { type: 'uri', label: '沖縄STモードを開く', uri: ST_MODE_LIFF_URL },
          },
          { type: 'text', text: '7組・8組 共通案内', size: 'xxs', color: '#64748B', align: 'center', wrap: true },
        ],
      },
    },
  };
}

export async function POST(request: Request) {
  if (!verifyAdminSessionRequest(request)) {
    return NextResponse.json({ success: false, message: 'Adminログインが必要です。' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }

  const activeBot = await getActiveLineBot();
  if (!activeBot?.accessToken) {
    return NextResponse.json({ success: false, message: '現在使用中のLINE公式アカウントが設定されていません。' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }

  const messages = applyCampusSyncFlexFooters([buildDayOneFlex()]);
  const key = retryKey();
  let response: Response;
  try {
    // Deliberately use only the official-account broadcast endpoint.
    // Do not call pushLineMessagesToRegisteredChats or any group/room API here.
    response = await fetch('https://api.line.me/v2/bot/message/broadcast', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + activeBot.accessToken,
        'Content-Type': 'application/json',
        'X-Line-Retry-Key': key,
      },
      body: JSON.stringify({ messages }),
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    console.error('ST Mode DAY 1 test broadcast connection failed:', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ success: false, message: 'LINE公式アカウントへの接続に失敗しました。' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }

  await recordLineDeliveryResponse(response, {
    channel: 'broadcast',
    destinationType: 'official_account',
    kind: 'okinawa_st_day1_test',
    botSlot: activeBot.slot,
    accessToken: activeBot.accessToken,
    retryKey: key,
    deliveryBatchId: key,
    messages,
  });

  if (!response.ok && response.status !== 409) {
    return NextResponse.json({ success: false, message: 'LINE APIがテスト配信を受け付けませんでした。', status: response.status }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }

  return NextResponse.json({
    success: true,
    alreadyAccepted: response.status === 409,
    botSlot: activeBot.slot,
    message: '初日分Flexを現在の公式アカウントの友だち向けに送信しました。登録済みグループへの送信処理は実行していません。',
  }, { headers: { 'Cache-Control': 'no-store' } });
}
