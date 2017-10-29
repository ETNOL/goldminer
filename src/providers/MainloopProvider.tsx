import * as React from 'react'
import { connect } from 'react-redux'
import { MainLoop } from '../core/Mainloop'
import { Types } from '../actions/Types' 
const mainLoop = new MainLoop()

interface IState {}
interface IProps {
	onUpdate(): void
}

class MainloopProvider extends React.Component<IProps, IState> {

	constructor () {
		super()
		this.onUpdate = this.onUpdate.bind(this)
		mainLoop.setUpdate(this.onUpdate)
		mainLoop.start()
	}

	render () {
		return ( <div>{ this.props.children }</div> ) 
	}

	onUpdate () {
		this.props.onUpdate()
	}
}

const mapDispatchToProps = (dispatch) => ({
	onUpdate: () => dispatch({type: Types.Update})
})

export default connect(() => ({}), mapDispatchToProps)(MainloopProvider)