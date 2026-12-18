import type { Furniture, Facing } from './map';
import manifest from './testMapData.json';

type Layer = { id: string; z: number; tile?: number[]; seat?: boolean; solid?: boolean; facing?: Facing; source?: boolean };

/** The same logical footprints used by the illustration preview, on both client and test room server. */
export function testFurniture(): Furniture[] {
  return (manifest as Layer[]).filter(s => !s.source).map(s => {
    const [x, y, w, h] = s.tile ?? [1, 2, 1, 1];
    return {
      id: s.id, x, y, w, h,
      kind: s.id === 'sofa' ? 'sofa' : s.seat ? 'diningChair' : s.solid ? 'meetingTable' : 'lamp',
      solid: !!s.solid, facing: s.facing, seat: s.seat ? 'focus' : undefined,
    };
  });
}
