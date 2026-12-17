// The package ships typings that are not reachable through its "exports" map under
// `moduleResolution: "bundler"`; declare the two helpers used by the a11y tests.
declare module 'dom-accessibility-api' {
  export function computeAccessibleName(root: Element, options?: Record<string, unknown>): string;
  export function computeAccessibleDescription(root: Element, options?: Record<string, unknown>): string;
}
