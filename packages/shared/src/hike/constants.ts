/**
 * F7 navigation constants (spec §6.4). These are PROPOSALS to be validated by outdoor field tests (F7 §13); they live in one
 * object so a tuning change is one reviewed edit covered by the boundary tests.
 */
export const HIKE = {
  /** A fix with a worse horizontal accuracy than this is noise for hiking decisions and is rejected outright. */
  ACCURACY_REJECT_M: 100,
  /** `good` ≤ 20 m, `fair` ≤ 50 m, `poor` ≤ 100 m. Poor fixes are shown but never used for progress, distance or verdicts. */
  ACCURACY_GOOD_M: 20,
  ACCURACY_FAIR_M: 50,
  /** Speeds above this (m/s) are not hiking speeds: the fix is a location jump. */
  MAX_SPEED_MPS: 15,
  /** A teleport is a jump larger than 3·accuracy + 50 m inside 2 s. */
  TELEPORT_BASE_M: 50, TELEPORT_ACCURACY_FACTOR: 3, TELEPORT_WINDOW_S: 2,
  /** This many mutually consistent rejected-as-jump fixes re-baseline the filter (the earlier fix was the wrong one). */
  REBASELINE_FIXES: 3,
  /** Track segments shorter than max(3 m, 1·accuracy) add no distance (standing still with wandering fixes). */
  TRACK_MIN_SEGMENT_M: 3, TRACK_ACCURACY_FACTOR: 2, SMOOTH_FIXES: 3, STATIONARY_SPEED_MPS: 0.3, STALE_REBASELINE_FIXES: 3,
  /** `near` d ≤ max(30, a); `off` d > max(50, 2a): line error, wide paths and simplification. */
  NEAR_BASE_M: 30, OFF_BASE_M: 50, OFF_ACCURACY_FACTOR: 2,
  OFF_MIN_FIXES: 4, OFF_MIN_SECONDS: 25, RECOVER_MIN_FIXES: 2, RECOVERED_SHOWN_S: 5,
  /** Renotify an `off` state only after growing by this much or after this long since "Razumem". */
  RENOTIFY_DISTANCE_M: 100, RENOTIFY_SECONDS: 600,
  /** Below this speed the walker is resting: no repeated haptics. */
  RESTING_SPEED_MPS: 0.3,
  GPS_STALE_S: 15, GPS_LOST_S: 60,
  /** Matching window around the current along-distance (metres, along the line). */
  WINDOW_BACK_M: 150, WINDOW_FORWARD_M: 400,
  /** A real turn-back: this many consecutive fixes agree on a position more than BACKTRACK_M behind. */
  BACKTRACK_M: 50, BACKTRACK_FIXES: 3,
  /** A different part of the line (outside the window) is accepted after this many consistent fixes near it. */
  JUMP_CONFIRM_FIXES: 3, JUMP_CONSISTENCY_M: 80,
  /** A hiker covers at most this much along the line per second between consecutive matched fixes. */
  MAX_ALONG_SPEED_MPS: 5,
  /** Distance at which a position counts as lying on the line when relocating. */
  RELOCATE_RADIUS_M: 120, RELOCATE_ACCURACY_FACTOR: 3,
  /** Distinct passes of the line must be at least this far apart along it to be separate candidates. */
  PASS_SEPARATION_M: 120,
  ARRIVAL_M: 40, LOOP_ARRIVAL_PROGRESS: 0.9,
  /** A stop counts as reached from this far before it: its planned break is then no longer ahead (F7-1 review: 25 m dropped the break too early). */
  AT_STOP_M: 10,
  STALE_RESTORE_HOURS: 12,
} as const;
export type FixClass = 'good' | 'fair' | 'poor';
