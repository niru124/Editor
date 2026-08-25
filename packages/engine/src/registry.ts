import type { AnimationPlugin, EffectPlugin, ElementPlugin } from "./types.js";

export class Registry {
  private elements = new Map<string, ElementPlugin>();
  private animations = new Map<string, AnimationPlugin>();
  private effects = new Map<string, EffectPlugin>();

  registerElement(plugin: ElementPlugin): void {
    if (this.elements.has(plugin.id)) {
      throw new Error(`Element plugin "${plugin.id}" is already registered`);
    }
    this.elements.set(plugin.id, plugin);
  }

  getElement(id: string): ElementPlugin | undefined {
    return this.elements.get(id);
  }

  listElements(): ElementPlugin[] {
    return [...this.elements.values()];
  }

  registerAnimation(plugin: AnimationPlugin): void {
    if (this.animations.has(plugin.id)) {
      throw new Error(`Animation plugin "${plugin.id}" is already registered`);
    }
    this.animations.set(plugin.id, plugin);
  }

  getAnimation(id: string): AnimationPlugin | undefined {
    return this.animations.get(id);
  }

  listAnimations(): AnimationPlugin[] {
    return [...this.animations.values()];
  }

  registerEffect(plugin: EffectPlugin): void {
    if (this.effects.has(plugin.id)) {
      throw new Error(`Effect plugin "${plugin.id}" is already registered`);
    }
    this.effects.set(plugin.id, plugin);
  }

  getEffect(id: string): EffectPlugin | undefined {
    return this.effects.get(id);
  }

  listEffects(): EffectPlugin[] {
    return [...this.effects.values()];
  }
}

export function createRegistry(): Registry {
  return new Registry();
}
