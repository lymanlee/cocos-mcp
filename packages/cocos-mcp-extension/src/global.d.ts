declare const Editor: any;
declare function require(id: string): any;
declare const Buffer: {
  byteLength(input: string): number;
};
declare const console: {
  log(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
};
