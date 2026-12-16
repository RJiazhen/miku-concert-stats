/**
 * Lab / showcase assembly timeline rate.
 *
 * Editable plans and exports use this rate. Shared compiled playback uses
 * the asset rate from MOSAIC_MOTION.playbackFps on both pages.
 */
export const LAB_ANIMATION_FPS = 60

/** Milliseconds per animation frame at {@link LAB_ANIMATION_FPS}. */
export const labAnimationFrameMs = (): number => 1000 / LAB_ANIMATION_FPS

/**
 * Total frame count for a duration at {@link LAB_ANIMATION_FPS}.
 *
 * @param durationSeconds Animation length in seconds
 */
export const labTotalFramesOf = (durationSeconds: number): number =>
  Math.max(2, Math.ceil(Math.max(1, durationSeconds) * LAB_ANIMATION_FPS))
