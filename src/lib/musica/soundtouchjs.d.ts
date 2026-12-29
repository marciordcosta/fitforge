declare module "soundtouchjs" {
  export class SoundTouch {
    pitchSemitones: number;
  }
  export class WebAudioBufferSource {
    constructor(buffer: AudioBuffer);
  }
  export class SimpleFilter {
    constructor(source: WebAudioBufferSource, pipe: SoundTouch);
    extract(target: Float32Array, numFrames?: number): number;
  }
}
