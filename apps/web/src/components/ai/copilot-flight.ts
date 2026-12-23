/**
 * v83 Ask BMU robot: where it sits (its corner, or "docked" beside Search in the top bar) and its Superman flight
 * between the two.
 *
 * - Place: remembered per browser (localStorage), shared across tabs; phones always keep the corner.
 * - Flight: a curved path (it rises above the straight line between the two spots), a crouch before take-off, a
 *   forward lean while flying, a shrink or grow to the new size, and a small bounce on landing. About 0.9 s.
 */
export type RobotPlace = "corner" | "bar";

const KEY = "bmu.askbmu.place";
const EVENT = "bmu:askbmu-place";

export function readPlace(): RobotPlace {
  if (typeof window === "undefined") return "corner";
  return window.localStorage.getItem(KEY) === "bar" ? "bar" : "corner";
}

export function savePlace(place: RobotPlace) {
  window.localStorage.setItem(KEY, place);
  window.dispatchEvent(new Event(EVENT));
}

/** For useSyncExternalStore: told when the place changes (here or in another tab). */
export function subscribePlace(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const FLIGHT_MS = 900;

/**
 * Keyframes for a robot drawn at `from` (its box on screen) that must end at `to`. The element is placed at `from`
 * (fixed) and moved with transforms only.
 */
export function flightKeyframes(from: DOMRect, to: DOMRect): Keyframe[] {
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const s = to.width / from.width;
  // Lean into the direction of travel (left: tilt left), and arc above the straight line.
  const lean = dx < 0 ? -24 : 24;
  const lift = -Math.min(160, Math.max(70, Math.hypot(dx, dy) * 0.22));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const at = (t: number, extraY = 0) => `translate(${dx * t}px, ${dy * t + lift * 4 * t * (1 - t) + extraY}px)`;
  return [
    { offset: 0, transform: `${at(0)} scale(1) rotate(0deg)` },
    // Crouch, then lift off.
    { offset: 0.1, transform: `${at(0, 6)} scale(${1.04}, ${0.9}) rotate(0deg)` },
    { offset: 0.22, transform: `${at(0.08)} scale(${lerp(1, s, 0.1)}) rotate(${lean}deg)`, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
    // Flying, arm out in front.
    { offset: 0.5, transform: `${at(0.5)} scale(${lerp(1, s, 0.5)}) rotate(${lean}deg)` },
    { offset: 0.8, transform: `${at(0.92)} scale(${lerp(1, s, 0.92)}) rotate(${lean * 0.6}deg)` },
    // Land and bounce.
    { offset: 0.9, transform: `${at(1, 4)} scale(${s * 1.08}, ${s * 0.92}) rotate(0deg)` },
    { offset: 0.96, transform: `${at(1, -3)} scale(${s * 0.97}, ${s * 1.04}) rotate(0deg)` },
    { offset: 1, transform: `${at(1)} scale(${s}) rotate(0deg)` },
  ];
}
