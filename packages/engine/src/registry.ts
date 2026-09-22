import type { AnimationPlugin, ElementPlugin, TransitionPlugin } from "./types.js";

export class Registry {
  private elements = new Map<string, ElementPlugin>();
  private animations = new Map<string, AnimationPlugin>();
  private transitions = new Map<string, TransitionPlugin>();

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

  /** Used by the custom-animation sync when user snippets change. */
  unregisterAnimation(id: string): void {
    this.animations.delete(id);
  }

  listAnimations(): AnimationPlugin[] {
    return [...this.animations.values()];
  }

  registerTransition(plugin: TransitionPlugin): void {
    if (this.transitions.has(plugin.id)) {
      throw new Error(`Transition plugin "${plugin.id}" is already registered`);
    }
    this.transitions.set(plugin.id, plugin);
  }

  /** Used by the custom-transition sync when user snippets change. */
  unregisterTransition(id: string): void {
    this.transitions.delete(id);
  }

  getTransition(id: string): TransitionPlugin | undefined {
    return this.transitions.get(id);
  }

  listTransitions(): TransitionPlugin[] {
    return [...this.transitions.values()];
  }
}

export function createRegistry(): Registry {
  return new Registry();
}
