import type { AvatarGenerator } from "./avatar.ts";
import type { EmbeddingProvider } from "./knowledge.ts";
import type { MannerExtractor } from "./manners.ts";
import type { AudioWatermarker, ContentGuard } from "./safety.ts";
import type { SpeechToText } from "./speech-to-text.ts";
import type { TutorLLM } from "./tutor.ts";
import type { LipSyncAligner, VoiceCloner, VoiceProvider } from "./voice.ts";

export type * from "./avatar.ts";
export type * from "./knowledge.ts";
export type * from "./manners.ts";
export type * from "./safety.ts";
export type * from "./speech-to-text.ts";
export type * from "./tutor.ts";
export type * from "./voice.ts";
export { GUARD_CATEGORIES } from "./safety.ts";

/** Port name → interface. */
export type PortMap = {
  avatar: AvatarGenerator;
  voiceCloner: VoiceCloner;
  voice: VoiceProvider;
  lipSync: LipSyncAligner;
  stt: SpeechToText;
  manners: MannerExtractor;
  tutor: TutorLLM;
  embeddings: EmbeddingProvider;
  guard: ContentGuard;
  watermark: AudioWatermarker;
};
