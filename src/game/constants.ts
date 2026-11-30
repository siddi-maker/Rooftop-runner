/** Tunable gameplay constants. All distances are metres, times in seconds. */
export const LANE_COUNT = 3;
export const LANE_WIDTH = 2.4;
/** x position of each lane centre (lane 0 = left). */
export const LANE_X: readonly number[] = [-LANE_WIDTH, 0, LANE_WIDTH];

export const SIM_HZ = 120;
export const SIM_DT = 1 / SIM_HZ;
/** Never simulate more than this much wall-clock time in one frame (avoids spiral of death). */
export const MAX_FRAME_TIME = 0.25;

export const LANE_CHANGE_TIME = 0.12;

export const GRAVITY = -38;
export const JUMP_VELOCITY = 13;
/** Airtime of a full jump on flat ground: 2v/g. */
export const JUMP_AIRTIME = (2 * JUMP_VELOCITY) / -GRAVITY;
export const FAST_DROP_VELOCITY = -26;
export const SLIDE_TIME = 0.6;
/** Grace period after running off a ledge during which a jump is still allowed. */
export const COYOTE_TIME = 0.09;
/** How long a buffered input stays valid. */
export const INPUT_BUFFER_TIME = 0.35;

export const PLAYER_WIDTH = 0.8;
export const PLAYER_DEPTH = 0.6;
export const PLAYER_HEIGHT = 1.8;
export const PLAYER_SLIDE_HEIGHT = 0.8;
/** Player falls to its death once this far below the roof it fell from. */
export const FALL_DEATH_DEPTH = 6;

export const SPEED_START = 11;
export const SPEED_MAX = 26;
/** Metres travelled to go from start speed to max speed (eased). */
export const SPEED_RAMP_DISTANCE = 3200;

/** Death slow-motion duration (real seconds) and time scale. */
export const DEATH_SLOWMO_TIME = 0.9;
export const DEATH_TIME_SCALE = 0.2;
