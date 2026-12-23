// The five stops of the night on the home page: the gate, then one world for
// each suit of a deck of cards. The words here are the page text; the 3D
// scenes are in scene/, the pictures in public/dream/world-*.webp.

export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs'

export type World = {
  suit: Suit
  name: string // for screen readers and the picture's place in the page
  time: string
  line: string
}

export const worlds: World[] = [
  { suit: 'spades', name: 'The historical world', time: '10 pm', line: 'Someone kept the fire through the night.' },
  { suit: 'hearts', name: 'The present world', time: 'Midnight', line: 'Tonight, that someone is you.' },
  { suit: 'diamonds', name: 'The tech world', time: '2 am', line: 'What you build in the dark lights the city.' },
  { suit: 'clubs', name: 'The dream world', time: '4 am', line: 'Keep going. It is almost morning.' },
]
