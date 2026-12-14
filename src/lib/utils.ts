export type ClassValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | ClassValue[]
  | Record<string, boolean | null | undefined>;

function toVal(mix: ClassValue): string {
  if (typeof mix === 'string' || typeof mix === 'number') {
    return String(mix);
  }
  if (!mix || typeof mix === 'boolean') {
    return '';
  }
  if (Array.isArray(mix)) {
    let out = '';
    for (let i = 0; i < mix.length; i++) {
      const part = toVal(mix[i]);
      if (part) {
        if (out) out += ' ';
        out += part;
      }
    }
    return out;
  }
  let out = '';
  for (const key in mix) {
    if (Object.prototype.hasOwnProperty.call(mix, key) && mix[key]) {
      if (out) out += ' ';
      out += key;
    }
  }
  return out;
}

export function cn(...inputs: ClassValue[]): string {
  let out = '';
  for (let i = 0; i < inputs.length; i++) {
    const part = toVal(inputs[i]);
    if (part) {
      if (out) out += ' ';
      out += part;
    }
  }
  return out;
}
