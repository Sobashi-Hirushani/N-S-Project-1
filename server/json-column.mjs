export function jsonColumn(value) {
  return typeof value === 'string' ? JSON.parse(value) : value;
}
