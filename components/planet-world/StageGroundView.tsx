'use client';

import CityGroundView from '@/components/planet-world/CityGroundView';
import SceneGroundView from '@/components/planet-world/ground/SceneGroundView';
import { getFrontierWorld } from '@/lib/planet-frontier';
import { getGroundClimate, getPlanetSky } from '@/lib/planet-ground-climate';
import { getGroundStage } from '@/lib/planet-ground-stage';

type Props = { planetId: string; planetName: string; atmosphereColor: string; stage: number; onBack: () => void };

/**
 * Temperate planets show the shared stage views under their own sky. Every other
 * planet has an environment of its own, which also grows with the civilization stage.
 */
export default function StageGroundView(props: Props) {
  const info = getGroundStage(props.stage);
  if (getGroundClimate(props.planetId) !== 'temperate' && getFrontierWorld(props.planetId)) {
    return <SceneGroundView {...props} key={props.planetId + info.stage} kind="frontier" stage={info.stage} stageName={info.name} />;
  }
  if (info.kind === 'cyber') return <CityGroundView {...props} stage={info.stage} title={info.name} sky={getPlanetSky(props.planetId)} />;
  return <SceneGroundView {...props} key={info.kind} kind={info.kind} stage={info.stage} stageName={info.name} />;
}
