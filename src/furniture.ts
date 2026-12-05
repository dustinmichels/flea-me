import {
  Bed,
  Bike,
  createLucideIcon,
  LampFloor,
  MirrorRectangular,
  Package,
  Refrigerator,
  Sofa,
} from "@lucide/vue";
import type { Kind } from "./types";

// Lucide has no dining table (its `Table` is a spreadsheet grid), dining chair (its `Armchair`
// reads as a small `Sofa`), dresser or shelf, so draw those in Lucide's 24px stroke style.
const Table = createLucideIcon({
  name: "furniture-table",
  size: 24,
  node: [
    ["rect", { x: "2", y: "7", width: "20", height: "3", rx: "1", key: "top" }],
    ["path", { d: "M5 10v9", key: "l" }],
    ["path", { d: "M19 10v9", key: "r" }],
    ["path", { d: "M5 15h14", key: "bar" }],
  ],
});

const Chair = createLucideIcon({
  name: "furniture-chair",
  size: 24,
  node: [
    ["rect", { x: "6", y: "2", width: "12", height: "8", rx: "2", key: "back" }],
    ["path", { d: "M5 14h14", key: "seat" }],
    ["path", { d: "M7 10v11", key: "l" }],
    ["path", { d: "M17 10v11", key: "r" }],
  ],
});

const Dresser = createLucideIcon({
  name: "furniture-dresser",
  size: 24,
  node: [
    ["rect", { x: "3", y: "3", width: "18", height: "16", rx: "2", key: "body" }],
    ["path", { d: "M3 8.5h18", key: "d1" }],
    ["path", { d: "M3 13.5h18", key: "d2" }],
    ["path", { d: "M6 19v2", key: "l" }],
    ["path", { d: "M18 19v2", key: "r" }],
  ],
});

const Shelf = createLucideIcon({
  name: "furniture-shelf",
  size: 24,
  node: [
    ["rect", { x: "4", y: "2", width: "16", height: "20", rx: "1", key: "frame" }],
    ["path", { d: "M4 9h16", key: "s1" }],
    ["path", { d: "M4 15h16", key: "s2" }],
    ["path", { d: "M8 9V5", key: "b1" }],
    ["path", { d: "M11 9V6", key: "b2" }],
    ["path", { d: "M8 15v-3", key: "b3" }],
  ],
});

export const KIND_ICONS = {
  table: Table,
  chair: Chair,
  couch: Sofa,
  bed: Bed,
  dresser: Dresser,
  shelf: Shelf,
  lamp: LampFloor,
  mirror: MirrorRectangular,
  appliance: Refrigerator,
  bike: Bike,
  other: Package,
} satisfies Record<Kind, unknown>;
