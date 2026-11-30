// The plan format: the single contract between the editor, a future LiDAR importer and the video scanner.
// All lengths are centimetres. Coordinates are top-down, x to the right, y down. Rotation is degrees clockwise.

export interface Vec {
  x: number;
  y: number;
}

export interface Vertex extends Vec {
  id: string;
}

export interface Wall {
  id: string;
  a: string; // vertex id
  b: string; // vertex id
  thickness: number;
}

export type OpeningKind = 'door' | 'window' | 'slider';

export interface Opening {
  id: string;
  wallId: string;
  kind: OpeningKind;
  /** Distance from the wall's `a` vertex to the opening's centre. */
  offset: number;
  width: number;
  /** Which jamb the door hinges on. */
  hinge: 'a' | 'b';
  /** Which side of the wall the door swings into: +1 is the left-hand normal of a→b. */
  side: 1 | -1;
  label?: string;
}

export interface Zone extends Vec {
  id: string;
  name: string;
}

export interface Plan {
  vertices: Vertex[];
  walls: Wall[];
  openings: Opening[];
  zones: Zone[];
  ceilingHeight: number;
  /** Optional provenance, e.g. 'sample', 'manual', 'lidar', 'video'. */
  source?: string;
}

export type Shape = 'rect' | 'circle' | 'L';

export type Category =
  | 'seating'
  | 'chair'
  | 'table'
  | 'storage'
  | 'bed'
  | 'kitchen'
  | 'bath'
  | 'decor'
  | 'rug'
  | 'tree'
  | 'heat'
  | 'structure'
  | 'custom';

export interface Item {
  id: string;
  catalogId?: string;
  name: string;
  category: Category;
  /** Kind within a category, used to offer sensible swaps (e.g. 'dining-table', 'sofa'). */
  kind?: string;
  shape: Shape;
  w: number; // width (local x)
  d: number; // depth (local y)
  h: number; // height
  /** For L shapes: thickness of each arm. */
  arm?: number;
  x: number; // centre
  y: number; // centre
  rotation: number;
  fixed: boolean;
  groupId?: string;
  /** Heat sources trigger the tree-distance warning. */
  heat?: boolean;
  /** Extra soft ring around the item (e.g. room for presents under a tree). */
  ring?: number;
  /** Confidence from a scan (0..1). Undefined means placed by hand. */
  confidence?: number;
}

export interface Layout {
  id: string;
  name: string;
  items: Item[];
  createdAt: number;
}

export type Units = 'imperial' | 'metric';

export interface Doc {
  version: 1;
  plan: Plan;
  layouts: Layout[];
  activeLayoutId: string;
  units: Units;
  /** Last edit time (ms since epoch); used to pick the newer copy when syncing devices. */
  updatedAt?: number;
}
