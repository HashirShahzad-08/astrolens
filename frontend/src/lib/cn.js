// Joins CSS class names and skips empty ones:
//   cn('a', false && 'b', 'c')  ->  'a c'
// (Aceternity and Magic UI use the clsx + tailwind-merge libraries for this;
// this tiny version avoids two extra dependencies.)
export function cn(...classes) {
  return classes.filter(Boolean).join(' ')
}
