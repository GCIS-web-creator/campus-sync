import { createClient, type User } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { normalizePlanetName, PLANET_NAME_MAX_LENGTH, VISIT_MIN_STAGE, VISIT_PRICE_MP, type VisitDestination } from '@/lib/planet-visit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SCHOOL_EMAIL = /^[0-9]{6}@tokyo\.soka\.ed\.jp$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LIST_LIMIT = 60;

const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store, max-age=0' },
});

function getAdminClient() {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Error('惑星システムのサーバー設定が不足しています。');
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
}

type Admin = ReturnType<typeof getAdminClient>;

async function getAuthenticatedUser(request: NextRequest): Promise<User | null> {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) throw new Error('Supabaseの公開設定がありません。');
  const token = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') || '')?.[1]?.trim();
  if (!token) return null;
  const response = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/user`, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) return null;
  return SCHOOL_EMAIL.test(String(user.email || '').trim()) ? user as User : null;
}

type PlanetRow = {
  id: string;
  user_id: string;
  planet_name: string;
  planet_asset_id: string;
  civilization_stage: number;
  is_public: boolean;
};
type SamplePlanetNpcRow = {
  id: string;
  owner_name: string;
  planet_name: string;
  planet_asset_id: string;
  civilization_stage: number;
};
const PLANET_COLUMNS = 'id,user_id,planet_name,planet_asset_id,civilization_stage,is_public';

/** Only a student's explicitly public profile display name may be shown; never expose the real name. */
async function getDisplayNames(admin: Admin, userIds: string[]) {
  const names = new Map<string, string>();
  for (let offset = 0; offset < userIds.length; offset += 200) {
    const { data, error } = await admin.from('student_profile_customizations')
      .select('user_id,display_name')
      .eq('is_public', true)
      .in('user_id', userIds.slice(offset, offset + 200));
    if (error) throw error;
    for (const row of data || []) {
      const name = String(row.display_name || '').trim();
      if (row.user_id && name) names.set(row.user_id, name);
    }
  }
  return names;
}

const toDestination = (planet: PlanetRow, names: Map<string, string>): VisitDestination => ({
  planetId: planet.id,
  planetName: planet.planet_name,
  ownerName: names.get(planet.user_id) || '表示名未設定',
  stage: planet.civilization_stage,
  planetAssetId: planet.planet_asset_id,
  isSampleBot: false,
});

async function getSampleNpcDestinations(admin: Admin): Promise<VisitDestination[]> {
  const { data, error } = await admin.rpc('campus_list_planet_sample_npcs');
  if (error) throw error;
  return ((data || []) as SamplePlanetNpcRow[]).map((npc) => ({
    planetId: npc.id,
    planetName: npc.planet_name,
    ownerName: npc.owner_name,
    stage: npc.civilization_stage,
    planetAssetId: npc.planet_asset_id,
    isSampleBot: true,
  }));
}

async function getOwnPlanet(admin: Admin, userId: string) {
  const { data, error } = await admin.from('campus_planets').select(PLANET_COLUMNS).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data as PlanetRow | null;
}

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return json({ success: false, message: 'ログインが必要です。' }, 401);
    const admin = getAdminClient();
    const mine = await getOwnPlanet(admin, user.id);
    if (!mine) return json({ success: false, message: '先に自分の惑星画面を開いてください。' }, 409);
    const ownNames = await getDisplayNames(admin, [user.id]);
    const me = { planetName: mine.planet_name, isPublic: mine.is_public, displayName: ownNames.get(user.id) || '' };
    const eligible = mine.civilization_stage >= VISIT_MIN_STAGE;
    if (!eligible) return json({ success: true, eligible, me, destinations: [], total: 0 });

    const planets: PlanetRow[] = [];
    for (let offset = 0; offset < 5000; offset += 1000) {
      const { data, error } = await admin.from('campus_planets')
        .select(PLANET_COLUMNS)
        .eq('is_public', true)
        .neq('user_id', user.id)
        .order('civilization_stage', { ascending: false })
        .order('id', { ascending: true })
        .range(offset, offset + 999);
      if (error) throw error;
      planets.push(...((data || []) as PlanetRow[]));
      if ((data || []).length < 1000) break;
    }
    const [names, sampleNpcs] = await Promise.all([
      getDisplayNames(admin, planets.map((planet) => planet.user_id)),
      getSampleNpcDestinations(admin),
    ]);
    const query = (request.nextUrl.searchParams.get('q') || '').trim().toLowerCase().slice(0, 60);
    const matched = [...planets.map((planet) => toDestination(planet, names)), ...sampleNpcs]
      .filter((item) => !query || (item.planetName + ' ' + item.ownerName).toLowerCase().includes(query));
    return json({ success: true, eligible, me, destinations: matched.slice(0, LIST_LIMIT), total: matched.length });
  } catch (error) {
    console.error('[planet-visits] GET failed:', error);
    return json({ success: false, message: '訪問先を読み込めませんでした。' }, 500);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return json({ success: false, message: 'ログインが必要です。' }, 401);
    const body = await request.json().catch(() => null) as { planet_name?: unknown; is_public?: unknown } | null;
    const changes: { planet_name?: string; is_public?: boolean; updated_at?: string } = {};
    if (body?.planet_name !== undefined) {
      const name = normalizePlanetName(body.planet_name);
      if (!name) return json({ success: false, message: `惑星名は1〜${PLANET_NAME_MAX_LENGTH}文字で入力してください。` }, 400);
      changes.planet_name = name;
    }
    if (typeof body?.is_public === 'boolean') changes.is_public = body.is_public;
    if (!Object.keys(changes).length) return json({ success: false, message: '変更内容がありません。' }, 400);
    changes.updated_at = new Date().toISOString();

    const { data, error } = await getAdminClient().from('campus_planets')
      .update(changes)
      .eq('user_id', user.id)
      .select('planet_name,is_public')
      .single();
    if (error) throw error;
    return json({ success: true, planetName: data.planet_name, isPublic: data.is_public });
  } catch (error) {
    console.error('[planet-visits] PATCH failed:', error);
    return json({ success: false, message: '設定を保存できませんでした。' }, 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return json({ success: false, message: 'ログインが必要です。' }, 401);
    const body = await request.json().catch(() => null) as { planet_id?: string; visit_id?: string } | null;
    if (!body?.planet_id || !UUID.test(body.planet_id) || !body.visit_id || !UUID.test(body.visit_id)) {
      return json({ success: false, message: '訪問先の指定が正しくありません。' }, 400);
    }
    const admin = getAdminClient();
    // The database function checks the civilization stage and the target before charging.
    const { data, error } = await admin.rpc('campus_purchase_planet_visit', {
      p_user_id: user.id,
      p_visit_id: body.visit_id,
      p_target_planet_id: body.planet_id,
    });
    if (error) {
      const message = String(error.message || '');
      if (/MPが不足|高度文明以上|訪問できません/.test(message)) return json({ success: false, message }, 409);
      console.error('[planet-visits] Visit purchase failed:', message);
      if (error.code === 'PGRST202') return json({ success: false, message: '惑星訪問は準備中です。' }, 503);
      return json({ success: false, message: 'ワープを開始できませんでした。再読み込みしてからお試しください。' }, 500);
    }
    const { data: planet, error: planetError } = await admin.from('campus_planets')
      .select(PLANET_COLUMNS).eq('id', body.planet_id).maybeSingle();
    if (planetError) throw planetError;

    let destination: VisitDestination | undefined;
    if (planet) {
      const names = await getDisplayNames(admin, [(planet as PlanetRow).user_id]);
      destination = toDestination(planet as PlanetRow, names);
    } else {
      destination = (await getSampleNpcDestinations(admin)).find((item) => item.planetId === body.planet_id);
    }
    if (!destination) return json({ success: false, message: '訪問先が見つかりません。' }, 404);

    const result = data as { balance?: number } | null;
    return json({ success: true, destination, balance: Number(result?.balance || 0), price: VISIT_PRICE_MP });
  } catch (error) {
    console.error('[planet-visits] POST failed:', error);
    return json({ success: false, message: 'ワープを開始できませんでした。' }, 500);
  }
}
