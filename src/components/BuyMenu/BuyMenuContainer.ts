import * as React from 'react'
import { connect } from 'react-redux'
import { onPurchase } from 'Actions'
import { BuyMenu as buyMenu } from './BuyMenu'
import { IStoreState, IMarketState, IGoldState, ILandState } from 'reducers'
import { Purchasables, IPurchasable } from '../../core/purchasables'

export interface IDispatch {
  onPurchase(purchased : IPurchasable): void
}

export interface IProps {
  purchasables: Array<IPurchasable>  
}

const mapStateToProps = (state: IStoreState) : IProps => ({
  purchasables: state.unpurchased 
})

const mapDispatchToProps = (dispatch) : IDispatch => ({
  onPurchase: (purchased: IPurchasable) => dispatch(onPurchase(purchased))
})

export const BuyMenu = connect(mapStateToProps, mapDispatchToProps)(buyMenu)

