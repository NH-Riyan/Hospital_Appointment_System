import type { ZodType } from "zod";

/** Parses `value` with `schema`; throws a ZodError (mapped to 400 by errorHandler). */
export function parse<T>(schema: ZodType<T>, value: unknown): T {
  return schema.parse(value);
}
