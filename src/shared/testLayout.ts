import { buildMapDef, type Furniture, type MapDef } from './map';
import studioOffice from './studioOffice.json';

/** /test 방과 클라이언트가 같은 가구 ID·충돌·좌석을 사용합니다. */
export function testFurniture(): Furniture[] {
  return (studioOffice.furniture as Furniture[]).map(item => ({ ...item }));
}

export function studioTestMap(): MapDef {
  const map = buildMapDef('office', testFurniture());
  map.spawns = studioOffice.spawns.map(([x, y]) => [x, y]);
  map.portalSpawn = [studioOffice.portalSpawn[0], studioOffice.portalSpawn[1]];
  return map;
}
