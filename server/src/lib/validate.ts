import type { ZodType, ZodTypeDef } from "zod";

/** Parses `value` with `schema`; throws a ZodError (mapped to 400 by errorHandler). */
export function parse<T>(schema: ZodType<T, ZodTypeDef, unknown>, value: unknown): T {
  return schema.parse(value);
}
