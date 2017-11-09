export enum purchasableTypes {
  "Excavators",
  "Crushers",
  "Sluicers",
  "Panners"
}

export interface IPurchasable {
  name: string
  type: purchasableTypes 
  multiplier: number
  cost: number
  waste?: number
}


export const Purchasables: Array<IPurchasable>  = [
  {
    name: 'Little Joe',
    type: purchasableTypes.Sluicers,
    multiplier: 3,
    waste: 2,
    cost: 5000
  }
] 
