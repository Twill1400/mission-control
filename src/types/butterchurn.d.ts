// Minimal types for butterchurn (MIT), which ships no TypeScript types.
declare module "butterchurn" {
  export type MilkdropPreset = Record<string, unknown>;
  export interface ButterchurnVisualizer {
    connectAudio(node: AudioNode): void;
    loadPreset(preset: MilkdropPreset, blendTime: number): void;
    setRendererSize(width: number, height: number): void;
    render(opts?: { elapsedTime?: number }): void;
  }
  const butterchurn: {
    createVisualizer(
      ctx: BaseAudioContext,
      canvas: HTMLCanvasElement,
      opts: { width: number; height: number; pixelRatio?: number; textureRatio?: number },
    ): ButterchurnVisualizer;
  };
  export default butterchurn;
}

declare module "butterchurn/lib/isSupported.min" {
  const isSupported: () => boolean;
  export default isSupported;
}

declare module "butterchurn-presets" {
  const presets: { getPresets(): Record<string, import("butterchurn").MilkdropPreset> };
  export default presets;
}

declare module "butterchurn-presets/lib/butterchurnPresetsExtra.min.js" {
  const presets: { getPresets(): Record<string, import("butterchurn").MilkdropPreset> };
  export default presets;
}
