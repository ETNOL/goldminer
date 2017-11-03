import * as React from 'react'

interface IBlockProps {

}

interface IBlockState {
  menuOpen: boolean
}

export default abstract class Block<P , S extends IBlockState> extends React.Component<P, S> {

  constructor() {
    super()
    this.toggleMenu = this.toggleMenu.bind(this)
  }

  abstract renderMenuContents() : JSX.Element


  renderMenu(): JSX.Element {
    const menu = this.state.menuOpen ? (
      <div className="block-menu">
          menu
      </div> 
    ): null

    return (
      <button onClick={this.toggleMenu}>
        M
        { menu }
      </button>
    )
  }


  toggleMenu() {
    this.setState({ menuOpen: !this.state.menuOpen })
  }

}
