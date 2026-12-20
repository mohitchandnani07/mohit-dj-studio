/**
 * MOHIT DJ STUDIO - Custom Real-Time AudioWorklet DSP Processor
 * Performs:
 * 1. Subharmonic Octave-Down Bass Synthesis (for Ultra Bass / Subwoofer modes)
 * 2. Analog Soft-Clip Saturation (warm harmonic drive)
 * 3. Mid/Side Stereo Field Widening
 * 4. 3D Low-Mid Binaural Spatial Decorrelation (Haas/phase widening)
 * 5. Brickwall Soft Peak Limiter (prevents harsh digital clipping when stacking bass modes)
 */
class MohitDjDspProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'subharmonicMix', defaultValue: 0, minValue: 0, maxValue: 0.8 },
      { name: 'warmDrive', defaultValue: 0, minValue: 0, maxValue: 1 },
      { name: 'stereoWidth', defaultValue: 1, minValue: 0, maxValue: 2.5 },
      { name: 'bass3dAmount', defaultValue: 0, minValue: 0, maxValue: 1 },
      { name: 'limiterCeiling', defaultValue: 0.96, minValue: 0.5, maxValue: 1 },
    ];
  }

  constructor() {
    super();
    this.lpState = 0;
    this.subLpState = 0;
    this.prevSign = 1;
    this.octaveFlip = 1;
    // Small circular delay buffer (~12ms at 48kHz = 576 samples) for 3D Bass spatial shift
    this.delayBufSize = 1024;
    this.delayL = new Float32Array(this.delayBufSize);
    this.delayR = new Float32Array(this.delayBufSize);
    this.writeIdx = 0;
    this.envFollower = 1;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || input.length === 0 || !output || output.length === 0) {
      return true;
    }

    const inL = input[0];
    const inR = input.length > 1 ? input[1] : input[0];
    const outL = output[0];
    const outR = output.length > 1 ? output[1] : output[0];

    const subMixArr = parameters.subharmonicMix;
    const driveArr = parameters.warmDrive;
    const widthArr = parameters.stereoWidth;
    const bass3dArr = parameters.bass3dAmount;
    const ceilingArr = parameters.limiterCeiling;

    // ~110Hz 1-pole lowpass coefficient for subharmonic extraction
    const lpAlpha = Math.min(0.45, (2 * Math.PI * 110) / sampleRate);
    // ~75Hz smoothing filter for synthesized octave-down sub
    const subAlpha = Math.min(0.35, (2 * Math.PI * 75) / sampleRate);
    // ~4.5ms delay offset in samples for 3D bass spatial Haas widening
    const haasSamples = Math.min(this.delayBufSize - 2, Math.max(16, Math.round(sampleRate * 0.0045)));

    for (let i = 0; i < inL.length; i++) {
      let l = inL[i];
      let r = inR[i];

      const subMix = subMixArr.length > 1 ? subMixArr[i] : subMixArr[0];
      const warmDrive = driveArr.length > 1 ? driveArr[i] : driveArr[0];
      const width = widthArr.length > 1 ? widthArr[i] : widthArr[0];
      const bass3d = bass3dArr.length > 1 ? bass3dArr[i] : bass3dArr[0];
      const ceiling = ceilingArr.length > 1 ? ceilingArr[i] : ceilingArr[0];

      // 1. Subharmonic Bass Synthesizer (half-frequency flip-flop triggered on low-passed zero crossings)
      if (subMix > 0.001) {
        const mono = 0.5 * (l + r);
        this.lpState += lpAlpha * (mono - this.lpState);
        const sign = this.lpState >= 0 ? 1 : -1;
        if (sign !== this.prevSign && sign > 0) {
          this.octaveFlip = -this.octaveFlip;
        }
        this.prevSign = sign;
        const rawSub = this.octaveFlip * Math.abs(this.lpState) * 1.45;
        this.subLpState += subAlpha * (rawSub - this.subLpState);
        const subSignal = this.subLpState * subMix;
        l += subSignal;
        r += subSignal;
      }

      // 2. Analog Soft-Clip Saturation
      if (warmDrive > 0.001) {
        const gain = 1 + warmDrive * 2.2;
        l = Math.tanh(l * gain) / Math.tanh(gain);
        r = Math.tanh(r * gain) / Math.tanh(gain);
      }

      // 3. 3D Bass Spatial Binaural Decorrelation
      this.delayL[this.writeIdx] = l;
      this.delayR[this.writeIdx] = r;
      if (bass3d > 0.001) {
        const readIdx = (this.writeIdx - haasSamples + this.delayBufSize) % this.delayBufSize;
        const crossL = this.delayR[readIdx] - r * 0.5;
        const crossR = this.delayL[readIdx] - l * 0.5;
        l = l + crossL * bass3d * 0.24;
        r = r + crossR * bass3d * 0.24;
      }
      this.writeIdx = (this.writeIdx + 1) % this.delayBufSize;

      // 4. Mid / Side Stereo Widening
      if (Math.abs(width - 1) > 0.005) {
        const mid = 0.5 * (l + r);
        const side = 0.5 * (l - r) * width;
        l = mid + side;
        r = mid - side;
      }

      // 5. Smooth Safety Brickwall Limiter
      const peak = Math.max(Math.abs(l), Math.abs(r));
      const targetGain = peak > ceiling ? ceiling / peak : 1;
      if (targetGain < this.envFollower) {
        // fast attack
        this.envFollower += 0.35 * (targetGain - this.envFollower);
      } else {
        // smooth release
        this.envFollower += 0.002 * (targetGain - this.envFollower);
      }

      outL[i] = Math.max(-0.995, Math.min(0.995, l * this.envFollower));
      outR[i] = Math.max(-0.995, Math.min(0.995, r * this.envFollower));
    }

    return true;
  }
}

registerProcessor('mohit-dj-dsp', MohitDjDspProcessor);
