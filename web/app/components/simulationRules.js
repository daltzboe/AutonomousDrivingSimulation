export const ROUTE_LENGTH_METERS = 1609.344;
const LEGACY_ROUTE_LENGTH_METERS = 2800;

/** Convert legacy scenario coordinates to the one-mile route coordinate system. */
export function routeMetersFromLegacyDistance(distance) {
  return distance * (ROUTE_LENGTH_METERS / LEGACY_ROUTE_LENGTH_METERS);
}

/** Keep simulation distance within the route's physical start and finish. */
export function clampRouteDistance(distance) {
  return Math.max(0, Math.min(ROUTE_LENGTH_METERS, distance));
}

/** Return route completion as a percentage, bounded to 0–100. */
export function getRouteProgress(distance) {
  return (clampRouteDistance(distance) / ROUTE_LENGTH_METERS) * 100;
}

/** Lanes 0–1 carry opposing traffic; lanes 2–3 carry the ego vehicle's direction. */
export function isOncomingLane(lane) {
  return lane === 0 || lane === 1;
}
