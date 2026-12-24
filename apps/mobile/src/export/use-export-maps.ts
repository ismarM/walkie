import { useEffect, useRef, useState } from 'react';
import type { MapAreaRequest, MapAreaResponse } from '@walkie/shared';
import { overviewOf, overviewSize, type ExportPlan } from './export-plan';
import { requestMapArea } from './map-area-api';
import type { ExportMaps } from './pages';

const PIXELS_PER_MM = 8; // about 200 dots per inch on paper
/** One request per map: the small overview first, then the detailed pages. */
export function mapRequests(plan: ExportPlan): MapAreaRequest[] {
  const {width, height} = overviewSize(plan);
  return [{...overviewOf(plan), width: width * PIXELS_PER_MM, height: height * PIXELS_PER_MM, features: false},
    ...plan.sheets.map(sheet => ({...sheet.frame, width: sheet.widthMm * PIXELS_PER_MM, height: sheet.heightMm * PIXELS_PER_MM, features: true}))];
}
const complete = (request: MapAreaRequest, area: MapAreaResponse | null | undefined) => !!area?.relief && (!request.features || area.features !== null);

export function useExportMaps(plan: ExportPlan | null) {
  const requests = plan ? mapRequests(plan) : [], key = JSON.stringify(requests);
  const loaded = useRef(new Map<string, MapAreaResponse | null>()).current;
  const [state, setState] = useState<{key: string; maps: ExportMaps} | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!requests.length) return;
    const cancel = new AbortController();
    setState(null);
    void Promise.all(requests.map(async request => {
      const id = JSON.stringify(request), before = loaded.get(id);
      if (complete(request, before)) return before!;
      const area = await requestMapArea(process.env.EXPO_PUBLIC_API_URL, request, cancel.signal);
      // A second try may bring only the other half; what is already here stays.
      const merged = area && before ? {...area, relief: area.relief ?? before.relief, features: area.features ?? before.features} : area ?? before ?? null;
      if (!cancel.signal.aborted) loaded.set(id, merged);
      return merged;
    })).then(([overview = null, ...sheets]) => { if (!cancel.signal.aborted) setState({key, maps: {overview, sheets}}); });
    return () => cancel.abort();
  }, [key, attempt]);
  const maps = state?.key === key ? state.maps : null;
  const roads = maps?.sheets.every(sheet => sheet?.features) ?? false, relief = maps !== null && [maps.overview, ...maps.sheets].every(area => area?.relief);
  const problem = !maps || (roads && relief) ? null : roads ? 'relief' : maps.sheets.some(sheet => sheet) ? 'roads' : 'all';
  return {maps, problem, retry: () => setAttempt(count => count + 1)} as const;
}
