import { FIGHTER_LIMITS, stallSpeedOf } from './fighter-flight.ts';
import {
  ATMOSPHERE_EXIT_ALTITUDE_KM, AIM_POINT_KM, CITY_SPEED_LIMIT_KM_S, GLIDE_ANGLE, overCity, LANDING_MAX_HEADING_ERROR, LANDING_MAX_SINK_KM_S, LANDING_MAX_SPEED_KM_S, RUNWAY_LENGTH_KM, TAKEOFF_SPEED_KM_S,
  FIGHTER_LANDING_MAX_SINK_KM_S, LAND_RUNWAY, canyonMask, isOverLandRunway, heightAboveGroundKm, runwayCoordinates, runwayHeadingError, type Airport, type FlightState,
} from './planet-spaceport.ts';

/** Instruction for a fighter: the land strip beside the waterway, wheels and flaps down, a flare at the end. */
function fighterGuidance(airport: Airport, state: FlightState, clearanceKm: number) {
  const gear = state.gear ?? 0;
  if (state.failure) return '着陸失敗：' + state.failure;
  if (state.grounded) {
    const { along, across } = runwayCoordinates(airport, state.position);
    if (!isOverLandRunway(along, across)) return '滑走路から外れています。ゆっくり戻ってください';
    return state.speed < 0.001
      ? '駐機中。O で加速し、時速' + Math.round(FIGHTER_LIMITS.rotateSpeed * 3_600) + 'km以上で ↑ を引いて離陸（その後 G で車輪を上げる）'
      : state.speed >= FIGHTER_LIMITS.rotateSpeed ? '↑ を引いて離陸 / SPACE でブレーキ' : '滑走中。O で加速、SPACE でブレーキ';
  }
  {
    const place = runwayCoordinates(airport, state.position);
    if (canyonMask(place.along, place.across) > 0.25) return '峡谷コース：谷底は高度100m、壁は1,100m。谷に沿って飛び、壁と接触すると墜落します（ロールで傾けて引くと曲がれます）';
  }
  if (state.pitch > 0.05 && (state.flaps ?? 0) < 0.05 && gear < 0.05) return '上昇中。高度' + ATMOSPHERE_EXIT_ALTITUDE_KM + 'kmを超えると宇宙に出ます';
  const { along, across, distance } = runwayCoordinates(airport, state.position);
  const height = heightAboveGroundKm(airport, state.position) - clearanceKm;
  if (distance > 60) return '黄色の矢印の先が空港です。「進入開始位置へ」でも移動できます';
  const eastward = state.heading.x * airport.east.x + state.heading.y * airport.east.y + state.heading.z * airport.east.z >= 0 ? 1 : -1;
  const toGo = (LAND_RUNWAY.alongKm - eastward * (LAND_RUNWAY.lengthKm / 2 - 0.25) - along) * eastward;
  if (distance < 25 && height < 3 && gear < 0.95) return '車輪を出してください（G）';
  if (distance < 25 && height < 3 && (state.flaps ?? 0) < 0.45) return 'フラップを出してください（F）';
  if (state.speed > FIGHTER_LIMITS.gearSpeed && gear > 0.05) return '速すぎます：車輪の制限速度を超えています';
  if (height < 0.12 && state.sink > FIGHTER_LANDING_MAX_SINK_KM_S) return '接地直前：↑ で引き起こす（フレア）';
  if (state.speed < stallSpeedOf(state.flaps ?? 0) * 1.15) return '失速に近い速度です。O で加速 / ↓ で機首を下げる';
  if (Math.abs(across - LAND_RUNWAY.acrossKm) > 0.08 && toGo > 0) return (((across - LAND_RUNWAY.acrossKm) * eastward > 0) ? '右 →' : '← 左') + ' に寄せてください（陸の滑走路は水路の北側）';
  const path = Math.max(0, toGo) * Math.tan(GLIDE_ANGLE * 0.75);
  if (toGo > 0 && height > path + 0.25) return '高すぎます。↓ で降下';
  if (toGo > 0 && height < path - 0.15) return '低すぎます。O で推力を足して機首を上げる';
  return '進入コース良好。接地の直前に ↑ でフレア';
}

/** One short instruction for the pilot, the most urgent first. */
export function approachGuidance(airport: Airport, state: FlightState, clearanceKm: number) {
  if (state.gear !== undefined) return fighterGuidance(airport, state, clearanceKm);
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
