export const geofencePalette = [
  '#e53935',
  '#1e88e5',
  '#43a047',
  '#fb8c00',
  '#8e24aa',
  '#00acc1',
  '#d81b60',
  '#6d4c41',
];

export const geofenceColor = (geofence, fallbackColor = geofencePalette[0]) => {
  const id = Number(geofence.id);
  return (
    geofence.attributes?.color ||
    (Number.isFinite(id) && id > 0 ? geofencePalette[id % geofencePalette.length] : fallbackColor)
  );
};
