export interface IPurchasable {
  name: string
  type: string
  multiplier: number
  cost: number
  waste?: number
}


export const Purchasables: Array<IPurchasable>  = [
  {
    name: 'Big Red',
    type: 'Sluice Box',
    multiplier: 3,
    waste: 2,
    cost: 5000
  }
] 
