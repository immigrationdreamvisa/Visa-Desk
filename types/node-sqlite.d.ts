declare module 'node:sqlite' {
  export interface DatabaseSyncOptions {
    open?: boolean;
    readOnly?: boolean;
    enableForeignKeyConstraints?: boolean;
    timeout?: number;
  }

  export type SQLInputValue = null | number | bigint | string | NodeJS.ArrayBufferView;
  export type SQLOutputValue = null | number | bigint | string | Uint8Array;

  export interface StatementSync {
    run(...namedParameters: SQLInputValue[]): { changes: number | bigint; lastInsertRowid: number | bigint };
    get(...namedParameters: SQLInputValue[]): Record<string, SQLOutputValue> | undefined;
    all(...namedParameters: SQLInputValue[]): Array<Record<string, SQLOutputValue>>;
  }

  export class DatabaseSync {
    constructor(location: string | URL, options?: DatabaseSyncOptions);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}
