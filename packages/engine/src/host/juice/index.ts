export { createJuice, type Juice, type JuiceOptions } from "./juice";
export {
  collectFeedback,
  planFeedback,
  type BurstSpec,
  type Feedback,
  type FeedbackDetector,
  type FeedbackType,
  type JuicePlan,
  type PlanRing,
  type PlanSound,
  type PlanText,
  type ScoreTier,
} from "./feedback";
export { clamp, clamp01, damp, ease, invLerp, lerp, lerpAngle, remap, wrapAngle, type Ease, type EaseName } from "./ease";
export {
  isSpringAtRest,
  SPRING,
  squashStretch,
  stepSpring,
  velocityStretch,
  type SpringConfig,
  type SpringState,
  type Stretch,
  type VelocityStretch,
} from "./spring";
export { createTweens, type TweenScheduler, type TweenSpec } from "./tween";
export { createParticles, PARTICLE_KINDS, type EmitOptions, type ParticleKind, type ParticleSystem, type ParticleView } from "./particles";
export { createRings, type RingSpec, type RingSystem } from "./rings";
export { createFloatingTexts, floatingTextPose, type FloatingTextPose, type FloatingTextSpec, type FloatingTextSystem } from "./texts";
export { createTrail, type Trail, type TrailStyle } from "./trail";
export { coverScale, createCamera, decayTrauma, shakeAmount, shakeNoise, zoomEnvelope, type Camera, type CameraOptions } from "./camera";
export { createFlash, drawSpeedLines, flashAlpha, type Flash, type SpeedLineOptions } from "./screen";
export {
  bannerPose,
  COUNTDOWN_LABELS,
  COUNTDOWN_STEP_MS,
  COUNTDOWN_TOTAL_MS,
  countdownAt,
  countdownCue,
  countUpValue,
  drawBanner,
  drawCountdown,
  drawEndScreen,
  drawTransition,
  END_COUNT_END_MS,
  transitionCover,
  type BannerPose,
  type CountdownPose,
  type EndScreenSpec,
  type SequenceStyle,
  type TransitionDirection,
} from "./sequences";
export { SOUND_NAMES, soundRecipe, type SoundName, type Voice } from "./sounds";
export { claimVoice, createAudioBus, sharedAudioBus, type AudioBus, type AudioBusDeps, type AudioStatus, type PlayOptions, type SoundSink } from "./audio";
export { createHaptics, HAPTIC_NAMES, HAPTIC_PATTERNS, sharedHaptics, type HapticName, type Haptics, type HapticSink } from "./haptics";
export { browserStorage, DEFAULT_FEEL_PREFS, FEEL_PREFS_KEY, loadFeelPrefs, parseFeelPrefs, updateFeelPrefs, type FeelPrefs, type PrefsStorage } from "./prefs";
export { prefersReducedMotion } from "./motion-pref";
export { BATON_PALETTE, DEFAULT_FONT, mergePalette, type JuicePalette } from "./palette";
