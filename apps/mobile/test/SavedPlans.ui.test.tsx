import React from 'react';
import {test,expect,jest} from '@jest/globals';
import {Alert} from 'react-native';
import {render,act,fireEvent,screen,waitFor} from '@testing-library/react-native';
import {SavedPlanSchema} from '@walkie/shared';
import {SavedPlansHarness, deletePlan, draft, savePlan, storedPlans} from './my-routes-harness';
import {PlansStoreProvider} from '../src/saved/PlansStoreProvider';
const start={latitude:46,longitude:14},end={latitude:47,longitude:15};
const saved=SavedPlanSchema.parse({id:'original',name:'Original',routeId:null,geometrySource:'openrouteservice',orderedWaypoints:[start,end],departureDateTime:null,plannedStops:[],revision:1,lastModified:'2026-11-23T10:00:00.000Z',request:{start,end,date:'2026-11-24'},results:{route:{distanceMeters:1000,durationSeconds:600,geometry:{type:'LineString',coordinates:[[14,46],[15,47]]}},weather:{status:'unavailable',samples:[]},pointsOfInterest:{status:'unavailable',items:[]},warnings:[]}});
test('save, list, open and delete use the real session of "Nova pot" and the durable store; an old "Načrtovalnik" plan opens in it (UI6 AC8)',async()=>{
 const open=jest.fn();
 const view=await render(<PlansStoreProvider uid="screen-user"><SavedPlansHarness onOpenCreate={open} /></PlansStoreProvider>);
 await waitFor(()=>expect(screen.getByText('Sinhronizirano')).toBeTruthy());
 await act(async()=>draft.start({points:[start,end],plan:saved.results}));
 await savePlan('Shrani v Moje poti','Testni pohod');
 await waitFor(()=>expect(screen.getByText('Načrt je shranjen.')).toBeTruthy());
 expect(storedPlans()).toEqual(['Testni pohod v1']);
 await act(async()=>draft.schedule.patch({pace: 'brisk'}));
 await savePlan('Shrani spremembe');
 await waitFor(()=>expect(storedPlans()).toEqual(['Testni pohod v2']));
 await act(async()=>draft.start());
 const alert=jest.spyOn(Alert,'alert').mockImplementation(()=>{});
 await fireEvent.press(screen.getByRole('button', {name: /^Priprava: Testni pohod/}));
 expect(open.mock.calls).toEqual([[false]]);   // "Priprava", not "Nova pot"
 expect(draft.result?.plan).toEqual(saved.results);
 expect(draft.draft.points.map(entry=>entry.point)).toEqual([start,end]);
 expect(draft.schedule.state.pace).toBe('brisk');
 await deletePlan('Testni pohod',alert,act);
 expect(alert).toHaveBeenLastCalledWith('Izbrišem načrt?','Testni pohod',expect.any(Array));
 await waitFor(()=>expect(screen.queryByRole('button',{name:/^Priprava: Testni pohod/})).toBeNull());
 expect(storedPlans()).toEqual([]);
 // The route stays open and is unsaved work now.
 expect(draft.draft.origin).toBeNull(); expect(draft.unfinished).toBe(true);
 // A record exactly as the old "Načrtovalnik" wrote it: no \"editor\" field.
 expect('editor' in saved).toBe(false);
 await act(async()=>draft.restore(saved));
 expect(draft.unfinished).toBe(false); expect(draft.pending).toBe(false); expect(draft.name).toBe('Original');
 alert.mockRestore(); await view.unmount();
});
