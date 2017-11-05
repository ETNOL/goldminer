import * as React from 'react'
import * as Chance from 'chance'
import { IDispatch, IProps } from './BuyMenuContainer'
const chance = new Chance()


export const BuyMenu = (props: IDispatch & IProps) => {

  const purchaseButtons = props.purchasables.map((item, index) => (
    <div>
      <button 
        data-index={index} 
        key={item.name} 
        onClick={onPurchase}
      >
        {item.name}
      </button>
    </div>
  ))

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

