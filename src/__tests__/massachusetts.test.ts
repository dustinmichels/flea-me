import { expect, test } from "bun:test";
import { inMassachusetts } from "../massachusetts";

test("towns in Massachusetts, including islands, are inside", () => {
  expect(inMassachusetts({ lat: 42.3917, lng: -71.1188 })).toBe(true); // Somerville
  expect(inMassachusetts({ lat: 41.9445, lng: -71.2856 })).toBe(true); // Attleboro, near RI
  expect(inMassachusetts({ lat: 41.2835, lng: -70.0995 })).toBe(true); // Nantucket
});

test("neighboring states and elsewhere are outside", () => {
  expect(inMassachusetts({ lat: 41.8787, lng: -71.3826 })).toBe(false); // Pawtucket, RI
  expect(inMassachusetts({ lat: 42.7654, lng: -71.4676 })).toBe(false); // Nashua, NH
  expect(inMassachusetts({ lat: 48.8566, lng: 2.3522 })).toBe(false); // Paris
});
