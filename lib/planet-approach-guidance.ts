import {
  ATMOSPHERE_EXIT_ALTITUDE_KM, AIM_POINT_KM, CITY_SPEED_LIMIT_KM_S, GLIDE_ANGLE, overCity, LANDING_MAX_HEADING_ERROR, LANDING_MAX_SINK_KM_S, LANDING_MAX_SPEED_KM_S, RUNWAY_LENGTH_KM, TAKEOFF_SPEED_KM_S,
  heightAboveGroundKm, runwayCoordinates, runwayHeadingError, type Airport, type FlightState,
} from './planet-spaceport.ts';

/** One short instruction for the pilot, the most urgent first. */
export function approachGuidance(airport: Airport, state: FlightState, clearanceKm: number) {
  if (state.failure) return '着陸失敗：' + state.failure;
  if (state.grounded) {
    if (state.speed < 0.001) return '停泊中。「入港する」で地下の収容施設へ。O で加速し時速' + Math.round(TAKEOFF_SPEED_KM_S * 3_600) + 'km以上で ↑ なら離水します';
    return state.speed >= TAKEOFF_SPEED_KM_S ? '↑ で離水できます / SPACE で減速' : '着水しました。SPACE か L で減速、O で加速';
  }
  if (state.pitch > 0.05) return '上昇中。高度' + ATMOSPHERE_EXIT_ALTITUDE_KM + 'kmを超えると宇宙に出ます';
  const { along, across, distance } = runwayCoordinates(airport, state.position);
  if (overCity(airport, state.position) && state.speed > CITY_SPEED_LIMIT_KM_S * 0.97) return '市街地上空は速度制限（時速' + Math.round(CITY_SPEED_LIMIT_KM_S * 3_600) + 'km）。自動で減速します';
  if (distance > 60) return '黄色の矢印の先が空港です。「進入開始位置へ」でも移動できます';
  // Which way the ship is crossing the airport decides left from right.
  const eastward = state.heading.x * airport.east.x + state.heading.y * airport.east.y + state.heading.z * airport.east.z >= 0 ? 1 : -1;
  const aim = -eastward * (RUNWAY_LENGTH_KM / 2 - AIM_POINT_KM);
  const toGo = (aim - along) * eastward;
  const height = heightAboveGroundKm(airport, state.position) - clearanceKm;
  if (toGo < -(RUNWAY_LENGTH_KM - AIM_POINT_KM * 2)) return '着水路を通り過ぎました。旋回して戻ってください';
  if (state.speed > LANDING_MAX_SPEED_KM_S) return '速すぎます。L で減速';
  if (runwayHeadingError(airport, state.heading) > LANDING_MAX_HEADING_ERROR) return '着水路の向きに機首を合わせてください（← →）';
  if (Math.abs(across) > 0.7) return (across * eastward > 0 ? '右 →' : '← 左') + ' に寄せてください';
  if (height < 0.35 && state.sink > LANDING_MAX_SINK_KM_S) return '降下が急です。↑ で引き起こす';
  const path = Math.max(0, toGo) * Math.tan(GLIDE_ANGLE);
  if (height > path + 0.35 && toGo > 0) return '高すぎます。↓ で降下';
  if (height < path - 0.3 && toGo > 1) return '低すぎます。↑ で機首を上げる';
  return '進入コース良好。このまま降ります';
}
