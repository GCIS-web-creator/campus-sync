import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 15;

const OKINAWA_LATITUDE = 26.2124;
const OKINAWA_LONGITUDE = 127.6809;
const TARGET_DATES = ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'];

const WEATHER_LABELS: Record<number, string> = {
  0: '快晴', 1: '晴れ', 2: '晴れ時々くもり', 3: 'くもり',
  45: '霧', 48: '着氷性の霧', 51: '霧雨', 53: '霧雨', 55: '霧雨',
  56: '着氷性の霧雨', 57: '着氷性の霧雨', 61: '雨', 63: '雨', 65: '雨',
  66: '着氷性の雨', 67: '着氷性の雨', 71: '弱い雪', 73: '雪', 75: '大雪',
  77: '細かな雪', 80: 'にわか雨', 81: 'にわか雨', 82: '強いにわか雨',
  85: 'にわか雪', 86: '強いにわか雪', 95: '雷雨',
  96: 'ひょうを伴う雷雨', 99: '強いひょうを伴う雷雨',
};

type OpenMeteoResponse = {
  daily?: Record<string, unknown>;
  hourly?: Record<string, unknown>;
};

function valuesAt(record: Record<string, unknown>, key: string, index: number): number | null {
  const values = record[key];
  const value = Array.isArray(values) ? values[index] : null;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export async function GET() {
  try {
    const params = new URLSearchParams({
      latitude: String(OKINAWA_LATITUDE),
      longitude: String(OKINAWA_LONGITUDE),
      timezone: 'Asia/Tokyo',
      forecast_days: '16',
      daily: [
        'weather_code', 'temperature_2m_max', 'temperature_2m_min',
        'precipitation_probability_max', 'precipitation_sum', 'wind_speed_10m_max',
      ].join(','),
      hourly: ['temperature_2m', 'precipitation_probability', 'precipitation', 'weather_code'].join(','),
    });
    const response = await fetch('https://api.open-meteo.com/v1/forecast?' + params.toString(), {
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error('Open-Meteo HTTP ' + response.status);
    const payload = await response.json() as OpenMeteoResponse;
    const daily = payload.daily || {};
    const hourly = payload.hourly || {};
    const dates = Array.isArray(daily.time) ? daily.time.map(String) : [];
    const hourTimes = Array.isArray(hourly.time) ? hourly.time.map(String) : [];

    const days = TARGET_DATES.map((date) => {
      const dayIndex = dates.indexOf(date);
      if (dayIndex < 0) return null;
      const hours = hourTimes.flatMap((time, hourIndex) => {
        if (time.slice(0, 10) !== date) return [];
        return [{
          time: time.slice(11, 16),
          temperatureC: valuesAt(hourly, 'temperature_2m', hourIndex),
          precipitationProbability: valuesAt(hourly, 'precipitation_probability', hourIndex),
          rainMm: Math.max(0, valuesAt(hourly, 'precipitation', hourIndex) ?? 0),
        }];
      });
      const code = valuesAt(daily, 'weather_code', dayIndex) ?? 3;
      return {
        date,
        weatherCode: code,
        description: WEATHER_LABELS[code] || '天気情報',
        highC: valuesAt(daily, 'temperature_2m_max', dayIndex),
        lowC: valuesAt(daily, 'temperature_2m_min', dayIndex),
        precipitationProbabilityMax: valuesAt(daily, 'precipitation_probability_max', dayIndex),
        precipitationTotalMm: Math.max(0, valuesAt(daily, 'precipitation_sum', dayIndex) ?? 0),
        windMaxKmh: valuesAt(daily, 'wind_speed_10m_max', dayIndex),
        hours,
      };
    }).filter((day): day is NonNullable<typeof day> => day !== null);

    return NextResponse.json({
      location: '沖縄県那覇市周辺',
      updatedAt: new Date().toISOString(),
      source: 'Open-Meteo',
      days,
    }, {
      headers: { 'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600' },
    });
  } catch (error) {
    console.error('Okinawa ST weather forecast failed:', error instanceof Error ? error.message : 'unknown');
    return NextResponse.json(
      { message: '沖縄の天気予報を取得できませんでした。' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
