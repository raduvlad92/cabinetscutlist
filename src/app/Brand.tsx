/** The logo. Wherever it shows it is a link back to the start screen. */
export function Brand({ home }: { home: () => void }) {
  return (
    <a
      className="brand"
      href="./"
      aria-label="Boardform home"
      title="Boardform home"
      onClick={e => {
        // A modified click opens the home page in a new tab, as any link would.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
        e.preventDefault()
        home()
      }}
    >
      <svg className="brand-mark" viewBox="0 0 28 28" aria-hidden="true">
        <rect x="3.5" y="3.5" width="21" height="21" rx="2.5" />
        <path d="M3.5 11h21M3.5 18h21M14 11v7" />
      </svg>
      <span>boardform</span>
    </a>
  )
}
