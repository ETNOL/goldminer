import { IAction, Types } from 'Actions'

export interface IProspectAction extends IAction {
}

export const onNewProspect = () : IProspectAction => ({
  type: Types.onNewProspect 
})