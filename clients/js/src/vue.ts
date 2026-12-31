import type { App, ComponentPublicInstance } from "vue";
import { catchExceptions, config, configure, slog, Slog, type SloggerConfig } from "./index.js";
import { registerLibFile } from "./stack.js";

registerLibFile(import.meta.url);

export { slog, configure, catchExceptions, Slog } from "./index.js";

export interface SloggerPluginOptions extends Partial<SloggerConfig> {
  /** Send errors caught by Vue's `app.config.errorHandler` (default true). */
  catchVueErrors?: boolean;
  /** Send uncaught window errors and unhandled promise rejections (default false). */
  catchWindowErrors?: boolean;
}

declare module "vue" {
  interface ComponentCustomProperties {
    $slog: typeof slog;
  }
}

function componentName(instance: ComponentPublicInstance | null): string {
  const type = (instance?.$ as any)?.type;
  return type?.name ?? type?.__name ?? "Anonymous";
}

export const SloggerPlugin = {
  install(app: App, options: SloggerPluginOptions = {}) {
    const { catchVueErrors = true, catchWindowErrors = false, ...cfg } = options;
    configure(cfg);
    app.config.globalProperties.$slog = slog;
    app.provide("slog", slog);

    // Disabled (no ENABLE_SLOG / enabled: false): $slog stays a no-op and Vue's error handling is untouched.
    if (catchVueErrors && config.enabled) {
      const previous = app.config.errorHandler;
      app.config.errorHandler = (err, instance, info) => {
        try {
          new Slog(null).exception(err).label(`<${componentName(instance)}> ${info}`).red();
        } catch {
          /* never break the app */
        }
        if (previous) previous(err, instance, info);
        else console.error(err); // Vue only logs by itself when no errorHandler is set
      };
    }
    if (catchWindowErrors) catchExceptions();
  },
};

export default SloggerPlugin;
