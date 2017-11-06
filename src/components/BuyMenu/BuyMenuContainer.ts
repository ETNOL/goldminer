import * as React from 'react'
import { connect } from 'react-redux'
import { onPurchase } from 'Actions'
import { BuyMenu as buyMenu } from './BuyMenu'
import { IStoreState, IPlayerState } from 'reducers'
import { Purchasables, IPurchasable } from '../../core/purchasables'

export interface IDispatch {
  onPurchase(purchased : IPurchasable): void
}

export interface IProps {
  player: IPlayerState
  purchasables: Array<IPurchasable>  
}

const mapStateToProps = (state: IStoreState) : IProps => ({
  purchasables: state.unpurchased,
  player: state.player
})

const mapDispatchToProps = (dispatch) : IDispatch => ({
  onPurchase: (purchased: IPurchasable) => dispatch(onPurchase(purchased))
})

export const BuyMenu = connect(mapStateToProps, mapDispatchToProps)(buyMenu)

