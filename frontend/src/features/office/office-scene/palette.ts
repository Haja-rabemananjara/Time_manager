/**
 * Professional colour palette for the 3D office scene.
 * Muted, architectural tones inspired by modern visualization software.
 * All colours are hex numbers for Three.js.
 */
import type { TeamKey } from "./layout";

// Sky and atmosphere — soft gradient feel
export const SKY_COLOR = 0xd4e5f7; // Pale blue-grey sky
export const FOG_COLOR = 0xe8eff5; // Light fog for depth

// Ground and terrain
export const GROUND_COLOR = 0x8fbc8f; // Sage green lawn
export const GROUND_ACCENT = 0x6b8e6b; // Darker grass patches
export const DIRT_PATH = 0xc4a67c; // Soil/dirt paths
export const STONE_PATH = 0xd4d0c8; // Stone pathways

// Roads and sidewalks
export const SIDEWALK_COLOR = 0xd9d5cc; // Warm concrete
export const SIDEWALK_EDGE = 0xb5b0a6; // Curb edge
export const ROAD_COLOR = 0x4a4a4a; // Dark asphalt
export const ROAD_LINE_COLOR = 0xf5f5dc; // Cream road markings
export const CROSSWALK_COLOR = 0xf0ece4; // Pedestrian crossing

// Building facades
export const BUILDING_FACADE = 0xf5f2ed; // Warm white facade
export const BUILDING_TRIM = 0x6b7a8f; // Steel blue-grey trim
export const WINDOW_FRAME = 0x9aa8b8; // Light grey frames
export const WINDOW_GLASS = 0xcfe4ee; // Pale, so that people stand out
export const WINDOW_INTERIOR = 0x2d3748; // Interior darkness
export const ENTRANCE_FLOOR = 0xc9c4ba; // Entry mat

// Neighbouring buildings — varied but harmonious
export const NEIGHBOUR_COLORS = [
  0xe8e4dc, 0xd4cfc6, 0xc9c4ba, 0xbdb8ae, 0xe0dbd2, 0xcbc6bd,
] as const;

// Vegetation — natural, varied greens
export const TRUNK_COLOR = 0x5d4037; // Rich brown
export const TRUNK_LIGHT = 0x6d4c41; // Lighter bark
export const CROWN_DARK = 0x2e7d32; // Deep forest green
export const CROWN_MID = 0x388e3c; // Medium green
export const CROWN_LIGHT = 0x4caf50; // Bright green
export const BUSH_COLOR = 0x558b2f; // Shrub green

// Street furniture
export const BENCH_WOOD = 0x795548; // Warm wood
export const BENCH_METAL = 0x607d8b; // Grey metal
export const LAMP_POST = 0x37474f; // Dark metal
export const LAMP_LIGHT = 0xfff8e1; // Warm light
export const PLANTER_COLOR = 0x8d6e63; // Terracotta

// Building internals (keeping original exports for compatibility)
export const SLAB_COLOR = 0xf0ece4; // Concrete slabs
export const PLATE_COLOR = 0xfaf8f5; // Floor interior
export const GLASS_COLOR = 0xa5c8e4; // Translucent glass

// Desks and furniture
export const DESK_COLOR = 0xb08968; // Warm wood desk
export const DESK_FREE_COLOR = 0xe7e5e4; // Pale: nobody works here
export const DESK_LEG_COLOR = 0x94a3b8; // Light metal
export const MUTED_AREA_COLOR = 0x94a3b8; // Area with nobody to show

/** Neutral clothing and ring, when the team or the presence is unknown. */
export const SHIRT_COLOR = 0xf1f5f9;
export const PANTS_COLOR = 0xcbd5e1;
export const SHOE_COLOR = 0x1e293b;
export const NEUTRAL_RING_COLOR = 0x64748b;
export const SKIN_COLORS = [0xf6d0b1, 0xe0a77e, 0xb97a52, 0x8a5a3b] as const;
export const HAIR_COLORS = [0x2b1d14, 0x5a3418, 0x161616, 0x7c4a24] as const;

/** One colour per team: carpet, shirts and sign. */
export const TEAM_COLORS: Record<TeamKey, number> = {
  it: 0x0369a1,
  finance: 0x7c3aed,
  hr: 0xbe185d,
  operations: 0xc2410c,
  customer_service: 0x0d9488,
  unassigned: 0x64748b,
};

// Street details
export const FLOWER_COLORS = [0xf472b6, 0xfacc15, 0xc084fc, 0xffffff] as const;
export const TRASH_BIN = 0x455a64; // Dark grey bin

// Workstation details
export const SCREEN_COLOR = 0x1f2937; // Monitor bezel
export const SCREEN_LIT_COLOR = 0x93c5fd; // Screen of someone at work
export const CHAIR_COLOR = 0x334155; // Office chair

// Selection and interaction states
export const HOVER_COLOR = 0x3b82f6;
export const SELECTED_COLOR = 0x2563eb;

/**
 * Presence status colours, matching the swatches of the presence list
 * (presence/model.ts STATUS_META). Status is never shown by colour alone:
 * the desk label always carries the status text too.
 */
export const STATUS_COLORS = {
  office: 0x10b981, // emerald-500
  remote: 0x3b82f6, // blue-500
  leave: 0x8b5cf6, // violet-500
  unavailable: 0xf97316, // orange-500
  left: 0x14b8a6, // teal-500
  off: 0x6366f1, // indigo-500
  absent: 0x94a3b8, // slate-400
} as const;

/** Beacon over the desk of the employee picked in the presence list. */
export const HIGHLIGHT_COLOR = 0xfacc15;

/**
 * Status chips over the heads: the hues above, dark enough for a white
 * drawing to reach 4.5:1 on them.
 */
export const STATUS_BADGE_COLORS = {
  office: 0x047857, // emerald-700
  remote: 0x1d4ed8, // blue-700
  leave: 0x6d28d9, // violet-700
  unavailable: 0xc2410c, // orange-700
  left: 0x0f766e, // teal-700
  off: 0x4338ca, // indigo-700
  absent: 0x475569, // slate-600
  unknown: 0x475569,
} as const;

export const BADGE_COLORS = {
  ink: 0x0f172a,
  pending: 0xfbbf24, // amber-400
} as const;
