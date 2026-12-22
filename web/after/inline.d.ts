/** A stylesheet that Vite hands over as text, with its small pictures inside it. */
declare module '*.css?inline' {
  const css: string
  export default css
}
