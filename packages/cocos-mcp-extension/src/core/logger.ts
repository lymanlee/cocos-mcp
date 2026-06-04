export interface Logger {
  info(message: string, extra?: unknown): void;
  warn(message: string, extra?: unknown): void;
  error(message: string, extra?: unknown): void;
}

export class ConsoleLogger implements Logger {
  constructor(private readonly scope: string) {}

  info(message: string, extra?: unknown): void {
    console.log(`[${this.scope}] ${message}`, extra ?? "");
  }

  warn(message: string, extra?: unknown): void {
    console.warn(`[${this.scope}] ${message}`, extra ?? "");
  }

  error(message: string, extra?: unknown): void {
    console.error(`[${this.scope}] ${message}`, extra ?? "");
  }
}
