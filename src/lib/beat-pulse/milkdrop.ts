// MilkDrop background layer, powered by Butterchurn (MIT). The library and its
// ~250 presets (about 1.5 MB) load only the first time MilkDrop is turned on.
import type { ButterchurnVisualizer, MilkdropPreset } from "butterchurn";

export class MilkdropLayer {
  readonly canvas = document.createElement("canvas");
  names: string[] = [];
  private viz: ButterchurnVisualizer | null = null;
  private presets: Record<string, MilkdropPreset> = {};
  private loaded = "";

  /** Loads Butterchurn and the presets, and starts listening to the song. */
  static async create(ac: BaseAudioContext, source: AudioNode, width: number, height: number): Promise<MilkdropLayer> {
    const [{ default: isSupported }, { default: butterchurn }, { default: main }, { default: extra }] = await Promise.all([
      import("butterchurn/lib/isSupported.min"),
      import("butterchurn"),
      import("butterchurn-presets"),
      import("butterchurn-presets/lib/butterchurnPresetsExtra.min.js"),
    ]);
    if (!isSupported()) throw new Error("This browser doesn't support WebGL 2, which MilkDrop needs.");
    const layer = new MilkdropLayer();
    layer.presets = { ...main.getPresets(), ...extra.getPresets() };
    layer.names = Object.keys(layer.presets).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
    layer.canvas.width = width;
    layer.canvas.height = height;
    layer.viz = butterchurn.createVisualizer(ac, layer.canvas, { width, height, pixelRatio: 1, textureRatio: 1 });
    layer.viz.connectAudio(source);
    return layer;
  }

  resize(width: number, height: number) {
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.viz?.setRendererSize(width, height);
  }

  /** Switches preset if it changed. Unknown names fall back to the first preset. */
  use(name: string, blendSeconds: number) {
    const key = this.presets[name] ? name : this.names[0];
    if (!key || key === this.loaded || !this.viz) return key;
    this.viz.loadPreset(this.presets[key], this.loaded ? blendSeconds : 0);
    this.loaded = key;
    return key;
  }

  random(except?: string) {
    if (this.names.length < 2) return this.names[0] ?? "";
    let n = except;
    while (n === except) n = this.names[Math.floor(Math.random() * this.names.length)];
    return n!;
  }

  /** elapsed: seconds since the last frame, when not running in real time. */
  render(elapsed?: number) {
    this.viz?.render(elapsed ? { elapsedTime: elapsed } : undefined);
  }

  dispose() {
    this.canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    this.viz = null;
  }
}
