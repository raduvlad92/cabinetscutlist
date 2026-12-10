import { useEffect, useMemo, useState } from 'react'
import { encode } from 'uqr'

/**
 * A QR code that opens this plan on a phone, straight in build mode. The plan travels inside the
 * link, so nothing is uploaded. Shown on wide screens only: a phone has no use for it.
 */
export function PhoneLink({ link }: { link: () => Promise<string> }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let live = true
    link()
      .then(made => live && setUrl(made))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [link])
  const code = useMemo(() => {
    if (!url) return null
    try {
      // The full four-module white margin the standard asks for: cameras find the code faster with it.
      const { data, size } = encode(url, { ecc: 'L', border: 4 })
      let path = ''
      data.forEach((row, y) =>
        row.forEach((dark, x) => {
          if (dark) path += 'M' + x + ' ' + y + 'h1v1h-1z'
        })
      )
      return { path, size }
    } catch {
      // A plan too large for one code: the share link still works.
      return null
    }
  }, [url])
  if (!code) return null
  return (
    <figure className="phone-link">
      <svg viewBox={'0 0 ' + code.size + ' ' + code.size} role="img" aria-label="QR code that opens this plan on a phone" shapeRendering="crispEdges">
        <rect width={code.size} height={code.size} fill="#fff" />
        <path d={code.path} fill="#143a30" />
      </svg>
      <figcaption>
        <strong>Continue on your phone</strong>
        Point its camera at the code and this plan opens there in build mode, ready for the bench. Nothing is uploaded: the plan is inside the code.
      </figcaption>
    </figure>
  )
}
