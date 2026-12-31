export interface SourceAdapter {
  describe(): string;
  listFiles(options?: { maxFiles?: number; extraExcludes?: string[] }): Promise<string[]>;
  readFile(relativePath: string, options?: { maxBytes?: number }): Promise<string>;
}
