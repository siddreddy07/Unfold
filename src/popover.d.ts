import 'react';
declare module 'react' {
  // React 18 passes these through only in their HTML spelling.
  interface ButtonHTMLAttributes<T> { popovertarget?: string }
  interface HTMLAttributes<T> { popover?: 'auto' | 'manual' }
}
