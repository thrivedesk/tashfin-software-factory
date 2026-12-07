/**
 * A small validator for the JSON Schema subset Tashfin's own schemas use (draft 2020-12): type, const, enum, required,
 * properties, additionalProperties (false or a schema), items, $ref to #/$defs, minimum, maximum, minLength,
 * minItems, uniqueItems, pattern. The schemas in schemas/ stay the single source of truth for both editors and the
 * CLI; tests compare this validator's verdicts with a full implementation.
 */
type S = Record<string, any>;

const typeOf = (v: unknown) =>
  v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
const typeOk = (want: string, v: unknown) => {
  const t = typeOf(v);
  return want === t || (want === 'number' && t === 'integer');
};
const show = (v: unknown) => JSON.stringify(v)?.slice(0, 60);

/** Errors as `path: message`; an empty list means valid. */
export function validate(schema: S, value: unknown): string[] {
  const errors: string[] = [];
  const root = schema;
  const walk = (s: S, v: any, path: string) => {
    if (s.$ref) {
      const name = String(s.$ref).replace(/^#\/\$defs\//, '');
      const def = root.$defs?.[name];
      if (!def) throw new Error(`schema: unknown $ref ${s.$ref}`);
      return walk(def, v, path);
    }
    const at = path || '(root)';
    if (s.const !== undefined && v !== s.const) return void errors.push(`${at}: must be ${show(s.const)}`);
    if (s.enum && !s.enum.includes(v)) return void errors.push(`${at}: must be one of ${s.enum.map(show).join(', ')}, not ${show(v)}`);
    if (s.type) {
      const types: string[] = [s.type].flat();
      if (!types.some((t) => typeOk(t, v))) return void errors.push(`${at}: must be ${types.join(' or ')}, not ${typeOf(v)}`);
    }
    if (typeof v === 'number') {
      if (s.minimum !== undefined && v < s.minimum) errors.push(`${at}: must be at least ${s.minimum}`);
      if (s.maximum !== undefined && v > s.maximum) errors.push(`${at}: must be at most ${s.maximum}`);
    }
    if (typeof v === 'string') {
      if (s.minLength !== undefined && v.length < s.minLength) errors.push(`${at}: must not be empty`);
      if (s.pattern && !new RegExp(s.pattern, 'u').test(v)) errors.push(`${at}: ${show(v)} does not match ${s.pattern}`);
    }
    if (Array.isArray(v)) {
      if (s.minItems !== undefined && v.length < s.minItems) errors.push(`${at}: needs at least ${s.minItems} item(s)`);
      if (s.uniqueItems && new Set(v.map((x) => JSON.stringify(x))).size !== v.length) errors.push(`${at}: items must be unique`);
      if (s.items) v.forEach((x, i) => walk(s.items, x, `${path}[${i}]`));
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const k of s.required ?? []) if (!(k in v)) errors.push(`${path ? path + '.' : ''}${k}: is required`);
      for (const [k, x] of Object.entries(v)) {
        const p = path ? `${path}.${k}` : k;
        if (s.properties?.[k]) walk(s.properties[k], x, p);
        else if (s.additionalProperties === false) errors.push(`${p}: unknown key`);
        else if (s.additionalProperties && typeof s.additionalProperties === 'object') walk(s.additionalProperties, x, p);
      }
    }
  };
  walk(schema, value, '');
  return errors;
}
