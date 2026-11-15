// Existing licensed images, reused without changing their bytes or Home crops.
const photos: Readonly<Record<string, number>> = {
  'lovrenska-jezera': require('../assets/routes/lovrenska-jezera.jpg'),
  storzic: require('../assets/routes/storzic.jpg'),
  ojstrica: require('../assets/routes/ojstrica.jpg'),
  piramida: require('../assets/routes/piramida.jpg'),
};
export function routePhoto(routeId: string): number | undefined {
  return Object.prototype.hasOwnProperty.call(photos, routeId) ? photos[routeId] : undefined;
}
