import { SupplyPicture } from '../art/supplies'
import type { Design, Purchase } from '../model'
import { buyText, supplyInfo } from '../supplyInfo'

/** One thing to buy: its picture, what to call it, what it does, how many, and what to ask for at the counter. */
function BuyRow({ p }: { p: Purchase }) {
  const info = supplyInfo(p.sku, p)
  const { buy, use } = buyText(p)
  const kit = p.packs === 0 && p.supplied > 0
  return (
    <li className={'buy-item' + (kit ? ' in-kit' : '')}>
      <SupplyPicture sku={p.sku} name={p.name} size={52} />
      <div>
        <strong>{info.name}</strong>
        {info.what && <small className="buy-what">{info.what}</small>}
        <span className="buy-pill">
          <b>{buy}</b>
          {use && <span> · {use}</span>}
        </span>
        {!kit && info.ask && (
          <small className="buy-ask">
            <b>Ask for:</b> {info.ask}
          </small>
        )}
        <small className="buy-label">{p.name}</small>
        {(p.rule || p.note) && (
          <details className="buy-how">
            <summary>How we counted</summary>
            {p.note && <small>{p.note}</small>}
            {p.rule && <small>{p.rule}</small>}
          </details>
        )}
      </div>
    </li>
  )
}

/**
 * The shopping list in the order a first-timer shops: the boards, the fittings to buy, what comes in a
 * kit already, with a picture of each so it can be found on the shelf without knowing its trade name.
 */
export function ShoppingList({ design: d }: { design: Design }) {
  const boards = d.purchases.filter(p => p.sku.startsWith('STOCK-'))
  const kit = d.purchases.filter(p => !p.sku.startsWith('STOCK-') && p.packs === 0 && p.supplied > 0)
  const buy = d.purchases.filter(p => !boards.includes(p) && !kit.includes(p))
  const sheets = boards.reduce((sum, p) => sum + p.packs, 0)
  const group = (title: string, note: string, items: Purchase[]) =>
    items.length > 0 && (
      <section className="buy-group" aria-label={title}>
        <h4>
          {title}
          <small>{note}</small>
        </h4>
        <ul className="buy-list">
          {items.map(p => (
            <BuyRow key={p.sku} p={p} />
          ))}
        </ul>
      </section>
    )
  return (
    <div className="shopping">
      {group('Boards', sheets === 1 ? 'One sheet makes every board.' : sheets + ' sheets in all.', boards)}
      {group('Fittings', 'Screws, hinges and the like. Take this list, or show the pictures, at the shop.', buy)}
      {group('Already in the kit', 'No need to buy these: they come in the box.', kit)}
    </div>
  )
}
