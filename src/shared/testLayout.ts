import type { Furniture, Facing } from './map';
import manifest from './testMapData.json';

type Layer = { id: string; z: number; tile?: number[]; seat?: boolean; solid?: boolean; facing?: Facing; source?: boolean };

/** The same logical footprints used by the illustration preview, on both client and test room server. */
export function testFurniture(): Furniture[] {
  return (manifest as Layer[]).filter(s => !s.source).map(s => {
    const [x, y, w, h] = s.id === 'coffee-machine' ? [2, 6, 1, 1] : (s.tile ?? [1, 2, 1, 1]);
    return {
      id: s.id, x, y, w, h,
      kind: s.id === 'sofa' ? 'sofa' : s.id === 'coffee-machine' ? 'coffeeMachine' : s.seat ? 'diningChair' : s.solid ? 'meetingTable' : 'lamp',
      solid: s.id === 'coffee-machine' ? false : !!s.solid,
      interactive: s.id === 'coffee-machine' ? 'coffee' : undefined,
      facing: s.facing ?? (s.id === 'coffee-machine' ? 'E' : undefined),
      seat: s.seat ? (s.id === 'sofa' ? 'chat' : 'focus') : undefined,
    };
  });
}
