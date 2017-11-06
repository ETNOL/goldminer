import * as React from 'react'
import * as Chance from 'chance'
import { asCurrency } from "../../core/Format"
import { IDispatch, IProps } from './BuyMenuContainer'
const chance = new Chance()


export const BuyMenu = (props: IDispatch & IProps) => {

  const purchaseButtons = props.purchasables.map((item, index) => {
      const { cash } = props.player
    return (
      <div className="purchasable" key={item.name}>
        <div className="purchaseable__name"> { item.name}</div>
        <div className="purchasable__price">Price: { asCurrency(item.cost) }</div>
        <button 
          className="purchasable__button"
          disabled={ item.cost > cash }
          data-index={index} 
          onClick={onPurchase}
        >
          Buy
        </button>
      </div>
    )
  })

  return (
    <div>
      {purchaseButtons}
    </div>
  )

  function onPurchase(e: React.SyntheticEvent<HTMLButtonElement>) {
    const index = e.currentTarget.getAttribute('data-index')
    props.onPurchase(props.purchasables[index])
  }
}

