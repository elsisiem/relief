export type Status = "PASS" | "FAIL" | "BLOCKED";

export type PlateState =
  | "queued"
  | "tracing"
  | "building"
  | "inspecting"
  | "reopened"
  | "awaiting_approval"
  | "approved"
  | "sent_back"
  | "described"
  | "published";

export interface Check {
  id: string;
  name: string;
  status: Status;
  measured?: string;
  rule?: string;
  image?: string;
  [k: string]: unknown;
}

export interface Evidence {
  verdict: Status;
  checks: Check[];
  summary?: string;
  feedback_for_tracer?: string;
}

export interface BrailleLabel {
  text: string;
  braille?: string;
  /** label anchor in plate mm, origin bottom-left */
  at?: [number, number];
  /** [x0, y0, x1, y1] in plate mm, origin bottom-left */
  bbox?: [number, number, number, number];
  /** what is embossed on the plate when the label was replaced by a short key */
  onPlate?: string;
  /** text recovered from the mesh by the inspector */
  readback?: string;
  match?: boolean;
  cells?: number;
  key?: string;
}

export interface Version {
  v: number;
  figure_py_url?: string;
  pdf_url?: string;
  stl_url?: string;
  preview_url?: string;
  fingertip_url?: string;
  brf_url?: string;
  braille_url?: string;
  evidence?: Evidence | null;
  labels?: BrailleLabel[];
  created?: string;
  note?: string;
  /** resolved by the data layer */
  base?: string;
}

export interface PlateEvent {
  t: string;
  actor: string;
  type: string;
  text: string;
  board_task?: string;
  data?: Record<string, unknown>;
}

export interface Plate {
  id: string;
  wsId?: string;
  title: string;
  kind?: string;
  state: PlateState;
  versions: Version[];
  description?: string;
  events: PlateEvent[];
  board?: { plan?: string; url?: string; tasks?: Record<string, string>; [k: string]: unknown };
  /** resolved by the data layer */
  original_url?: string;
  source?: "blob" | "fixture";
  plate_mm?: [number, number];
  updated?: string;
  /** a visitor-editable copy under relief/demo/; never touches the real Board or the real rules */
  demo?: boolean;
  demo_source?: string;
}

export interface Worksheet {
  id: string;
  title: string;
  created: string;
  figures: string[];
  board?: Record<string, unknown>;
}

export interface Rule {
  n: number;
  text: string;
  plate?: string;
  plateTitle?: string;
  t?: string;
  note?: string;
  by?: string;
}

export interface Snapshot {
  source: "blob" | "fixture";
  plates: Plate[];
  worksheets: Worksheet[];
  rules: Rule[];
  demo: Plate[];
  demoRules: Rule[];
  fetchedAt: string;
}
